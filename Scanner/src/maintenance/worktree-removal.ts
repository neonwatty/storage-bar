import { lstatSync } from "node:fs";
import { dirname } from "node:path";
import { isDeepStrictEqual } from "node:util";
import type {
  CacheScope,
  CacheStatus,
  WorktreeTarget,
} from "./cache-selection.js";
import type { Config } from "./config.js";
import { stillIdle } from "./checkout-idle.js";
import { projectIdentity, registrationEvidence } from "./entry.js";
import {
  branchAt,
  commonGitDir,
  inspectCheckout,
  published,
  worktrees,
} from "./git-inventory.js";
import { identity, inspectFiles } from "./identity.js";
import { beneath, type Command } from "./system.js";
import { fixtureState, survivor } from "./worktree-evidence.js";
import { stageCheckout } from "./worktree-staging.js";

function registrations(
  run: Command,
  row: WorktreeTarget,
  expected?: string,
  physical = expected,
) {
  const { project, worktreeIdentity: proof } = row;
  const trees = worktrees(run, project);
  const matches = trees.filter((tree) => tree.path === expected);
  if (
    trees[0]?.path !== project ||
    projectIdentity(run, project) !== proof.projectId ||
    (expected &&
      (matches.length !== 1 ||
        matches[0]!.main ||
        (physical === expected && matches[0]!.guarded) ||
        matches[0]!.head !== proof.head ||
        matches[0]!.branch !== proof.branch ||
        !physical ||
        identity(physical) !== proof.rootId ||
        trees.some(
          (other) => other.path !== expected && beneath(other.path, expected),
        )))
  )
    throw new Error("Git registration changed");
  const shared = commonGitDir(run, project);
  const survivors = trees
    .filter((tree) => tree.path !== expected)
    .map((tree) => survivor(run, tree, shared));
  if (!branchAt(run, row.project, proof.branch, proof.head))
    throw new Error("Reviewed branch changed");
  return survivors;
}

function clean(run: Command, path: string, row: WorktreeTarget) {
  const facts = inspectCheckout(run, path);
  if (
    !facts.changed &&
    !facts.privateFiles &&
    !facts.hasSubmodules &&
    !facts.operationInProgress &&
    facts.lastActivity !== null &&
    facts.lastActivity <= Date.parse(row.lastActivityAt!)
  )
    return facts.gitDirectory;
}

function unchanged(run: Command, row: WorktreeTarget) {
  const { target, worktreeIdentity: proof } = row;
  if (lstatSync(target).dev !== lstatSync(dirname(target)).dev) return;
  const directory = clean(run, target, row);
  if (!directory) return;
  const registration = registrationEvidence(directory, target);
  if (
    registration.latest <= Date.parse(row.lastActivityAt!) &&
    registration.id === proof.registrationId &&
    identity(target) === proof.rootId &&
    inspectFiles(target).fingerprint === proof.fingerprint
  )
    return { directory, registration };
}

export function removeWorktree(
  run: Command,
  config: Config,
  row: WorktreeTarget,
  scope: CacheScope,
  approved: () => boolean,
): CacheStatus {
  if (
    scope.mode !== "batches" ||
    !scope.authorized ||
    !isDeepStrictEqual(
      scope.worktreeFixtures?.get(row.target),
      row.worktreeIdentity,
    )
  )
    return "held";
  const repo = config.repositories.find(({ path }) => path === row.project);
  const reachable = () =>
    published(
      run,
      row.project,
      row.worktreeIdentity.head,
      repo?.publishedRef ?? null,
    );
  const survivors = registrations(run, row, row.target);
  const original = unchanged(run, row);
  if (!original || !reachable() || !approved()) return "held";
  return stageCheckout({
    run,
    row,
    approved,
    ...original,
    reachable,
    evidence: () => fixtureState(row.project, survivors),
    idle: (root) =>
      stillIdle(row, config, run, scope.engine, [root, original.directory]),
    clean: (path) => clean(run, path, row) === original.directory,
    verified: (path, physical) =>
      isDeepStrictEqual(registrations(run, row, path, physical), survivors),
  });
}
