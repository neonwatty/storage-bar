import { lstatSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { isDeepStrictEqual } from "node:util";
import type {
  CacheScope,
  CacheStatus,
  WorktreeTarget,
} from "./cache-selection.js";
import { absent } from "./cache-staging.js";
import type { Config } from "./config.js";
import { projectIdentity, registrationIdentity } from "./entry.js";
import {
  git,
  inspectCheckout,
  published,
  worktrees,
  type Worktree,
} from "./git-inventory.js";
import { identity, inspectFiles } from "./identity.js";
import { beneath, type Command } from "./system.js";

function branchIntact(run: Command, row: WorktreeTarget) {
  const { branch, head } = row.worktreeIdentity;
  const ref = git(run, row.project, "show-ref", "--verify", "--hash", branch);
  return ref.status === 0 && ref.output.trim() === head;
}

function registrations(run: Command, project: string) {
  return worktrees(run, project).map((tree) => ({
    ...tree,
    rootId: identity(tree.path),
  }));
}

function matches(
  row: WorktreeTarget,
  trees: (Worktree & { rootId: string })[],
) {
  const current = trees.filter((tree) => tree.path === row.target);
  const proof = row.worktreeIdentity;
  return (
    trees[0]?.path === row.project &&
    current.length === 1 &&
    !current[0]!.main &&
    !current[0]!.guarded &&
    current[0]!.head === proof.head &&
    current[0]!.branch === proof.branch &&
    current[0]!.rootId === proof.rootId &&
    !trees.some(
      (other) => other.path !== row.target && beneath(other.path, row.target),
    )
  );
}

// The planner already checked eligibility under the inventory lock. Pin the
// exact registration, branch and checkout contents again just before Git runs.
function unchanged(run: Command, config: Config, row: WorktreeTarget) {
  const { target, project, worktreeIdentity: proof } = row;
  const repo = config.repositories.find((repo) => repo.path === project);
  if (
    !repo?.publishedRef ||
    !published(run, project, proof.head, repo.publishedRef) ||
    !branchIntact(run, row) ||
    projectIdentity(run, project) !== proof.projectId ||
    lstatSync(target).dev !== lstatSync(dirname(target)).dev
  )
    return false;
  const facts = inspectCheckout(run, target);
  const marker = join(facts.gitDirectory, "gitdir");
  return (
    !facts.changed &&
    !facts.privateFiles &&
    !facts.hasSubmodules &&
    !facts.operationInProgress &&
    facts.lastActivity !== null &&
    facts.lastActivity <= Date.parse(row.lastActivityAt!) &&
    registrationIdentity(run, project, target, facts.gitDirectory) ===
      proof.registrationId &&
    lstatSync(marker).isFile() &&
    readFileSync(marker, "utf8") === join(target, ".git") + "\n" &&
    identity(target) === proof.rootId &&
    inspectFiles(target).fingerprint === proof.fingerprint
  );
}

export function removeWorktree(
  run: Command,
  config: Config,
  row: WorktreeTarget,
  scope: CacheScope,
  approved: () => boolean,
): CacheStatus {
  const { target, project } = row;
  if (
    scope.mode !== "batches" ||
    !scope.authorized ||
    !isDeepStrictEqual(
      scope.worktreeFixtures?.get(target),
      row.worktreeIdentity,
    )
  )
    return "held";
  const before = registrations(run, project);
  if (!matches(row, before) || !unchanged(run, config, row) || !approved())
    return "held";
  const survivors = before.filter((tree) => tree.path !== target);
  try {
    const result = git(run, project, "worktree", "remove", "--", target);
    // Even a successful exit is insufficient. A partial removal, missing
    // sibling, lost branch or unreadable registry stops the rest of the batch.
    return result.status === 0 &&
      projectIdentity(run, project) === row.worktreeIdentity.projectId &&
      isDeepStrictEqual(registrations(run, project), survivors) &&
      branchIntact(run, row) &&
      absent(target)
      ? "removed"
      : "unverified";
  } catch {
    return "unverified";
  }
}
