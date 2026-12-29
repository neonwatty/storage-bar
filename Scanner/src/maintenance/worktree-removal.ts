import { lstatSync } from "node:fs";
import { dirname } from "node:path";
import { isDeepStrictEqual } from "node:util";
import type {
  CacheScope,
  CacheStatus,
  WorktreeTarget,
} from "./cache-selection.js";
import type { Config } from "./config.js";
import { projectIdentity, registrationEvidence } from "./entry.js";
import {
  commonGitDir,
  git,
  inspectCheckout,
  published,
  worktrees,
  type Worktree,
} from "./git-inventory.js";
import { identity, inspectFiles } from "./identity.js";
import { beneath, type Command } from "./system.js";
import { stageCheckout } from "./worktree-staging.js";

function branchIntact(run: Command, row: WorktreeTarget) {
  const { branch, head } = row.worktreeIdentity;
  const ref = git(run, row.project, "show-ref", "--verify", "--hash", branch);
  return ref.status === 0 && ref.output.trim() === head;
}

// A porcelain row can outlive a broken or redirected .git pointer. Read
// through each survivor and verify its reciprocal registration independently.
function survivor(run: Command, tree: Worktree, shared: string) {
  const { path } = tree;
  const root = git(run, path, "rev-parse", "--show-toplevel");
  const head = git(run, path, "rev-parse", "HEAD");
  const admin = git(run, path, "rev-parse", "--absolute-git-dir");
  if (
    root.status !== 0 ||
    root.output.trim() !== path ||
    head.status !== 0 ||
    head.output.trim() !== tree.head ||
    admin.status !== 0 ||
    commonGitDir(run, path) !== shared
  )
    throw new Error("Surviving checkout could not be verified");
  const directory = admin.output.trim();
  const registration = tree.main
    ? identity(directory)
    : registrationEvidence(directory, path).id;
  return { ...tree, rootId: identity(path), registration };
}

function registrations(run: Command, row: WorktreeTarget, expected?: string) {
  const { project, worktreeIdentity: proof } = row;
  const trees = worktrees(run, project);
  const matches = trees.filter((tree) => tree.path === expected);
  if (
    trees[0]?.path !== project ||
    projectIdentity(run, project) !== proof.projectId ||
    !branchIntact(run, row) ||
    (expected &&
      (matches.length !== 1 ||
        matches[0]!.main ||
        matches[0]!.guarded ||
        matches[0]!.head !== proof.head ||
        matches[0]!.branch !== proof.branch ||
        identity(expected) !== proof.rootId ||
        trees.some(
          (other) => other.path !== expected && beneath(other.path, expected),
        )))
  )
    throw new Error("Git registration changed");
  const shared = commonGitDir(run, project);
  return trees
    .filter((tree) => tree.path !== expected)
    .map((tree) => survivor(run, tree, shared));
}

function unchanged(run: Command, config: Config, row: WorktreeTarget) {
  const { target, project, worktreeIdentity: proof } = row;
  const repo = config.repositories.find((repo) => repo.path === project);
  if (
    !repo?.publishedRef ||
    !published(run, project, proof.head, repo.publishedRef) ||
    lstatSync(target).dev !== lstatSync(dirname(target)).dev
  )
    return;
  const facts = inspectCheckout(run, target);
  const registration = registrationEvidence(facts.gitDirectory, target);
  if (
    !facts.changed &&
    !facts.privateFiles &&
    !facts.hasSubmodules &&
    !facts.operationInProgress &&
    facts.lastActivity !== null &&
    Math.max(facts.lastActivity, registration.latest) <=
      Date.parse(row.lastActivityAt!) &&
    registration.id === proof.registrationId &&
    identity(target) === proof.rootId &&
    inspectFiles(target).fingerprint === proof.fingerprint
  )
    return { directory: facts.gitDirectory, stable: registration.stable };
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
  const survivors = registrations(run, row, row.target);
  const original = unchanged(run, config, row);
  if (!original || !approved()) return "held";
  return stageCheckout({
    run,
    row,
    approved,
    ...original,
    verified: (path) =>
      isDeepStrictEqual(registrations(run, row, path), survivors),
  });
}
