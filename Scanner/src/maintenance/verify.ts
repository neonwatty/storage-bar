import { lstatSync, statfsSync } from "node:fs";
import { pendingCache } from "./cache-staging.js";
import type { Config } from "./config.js";
import { inventoryDocker } from "./docker.js";
import {
  branchAt,
  commonGitDir,
  published,
  worktrees,
} from "./git-inventory.js";
import { projectIdentity } from "./entry.js";
import { identity } from "./identity.js";
import { survivor } from "./worktree-evidence.js";
import { pendingWorktree } from "./worktree-staging.js";
import type { ReviewTarget } from "./review.js";
import type { Command } from "./system.js";

type Result = "verified" | "present" | "unverified";

function present(path: string): boolean {
  try {
    lstatSync(path);
    return true;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return false;
    throw error;
  }
}

function verifyGit(row: ReviewTarget, run: Command, config: Config): Result {
  if (row.bucket === "cache" && pendingCache(row.target)) return "unverified";
  if (present(row.target)) return "present";
  if (!row.project || !present(row.project)) return "unverified";
  if (row.bucket !== "worktree") return "verified";
  const { project, checkout } = row;
  if (
    projectIdentity(run, project) !== row.projectId ||
    pendingWorktree(row.target, checkout?.rootId)
  )
    return "unverified";
  const trees = worktrees(run, project);
  if (trees.some((tree) => tree.path === row.target)) return "present";
  // A Git move leaves the reviewed directory and registration alive under
  // another path. Newer reports also bind the branch that must survive.
  if (
    !checkout ||
    trees.some((tree) => identity(tree.path) === checkout.rootId)
  )
    return "unverified";
  const { branch, head } = checkout;
  if (branch !== undefined) {
    const shared = commonGitDir(run, project);
    for (const tree of trees) survivor(run, tree, shared);
  }
  if (branch !== undefined && branch !== "detached") {
    const ref = config.repositories.find(
      (repo) => repo.path === project,
    )?.publishedRef;
    if (
      trees.some((tree) => tree.branch === branch) ||
      !published(run, project, head, ref ?? null) ||
      !branchAt(run, project, branch, head)
    )
      return "unverified";
  }
  if (present(row.target) || pendingWorktree(row.target, checkout?.rootId))
    return "unverified";
  return "verified";
}

export function verify(
  targets: ReviewTarget[],
  config: Config,
  run: Command,
  now: number,
  expectedEngine?: string,
) {
  const needsDocker = targets.some(
    (row) => row.bucket === "container" || row.bucket === "image",
  );
  const docker =
    needsDocker && config.orbStack
      ? inventoryDocker(config, run, now)
      : undefined;
  const states =
    docker &&
    !docker.issues.length &&
    docker.dockerHistory &&
    expectedEngine &&
    docker.dockerHistory.engineId === expectedEngine
      ? new Map(docker.dockerHistory.objects.map((row) => [row.id, row.state]))
      : null;
  const results = targets.map((row) => {
    let status: Result = "unverified";
    try {
      if (row.bucket === "cache" || row.bucket === "worktree") {
        status = verifyGit(row, run, config);
      } else if (states) {
        const state = states.get(row.target);
        status =
          state === undefined || (row.action === "stop" && state === "exited")
            ? "verified"
            : "present";
      }
    } catch {
      status = "unverified";
    }
    const { bucket, target, action } = row;
    return { bucket, target, action, status };
  });
  let freeBytes = null;
  try {
    const disk = statfsSync(config.diskPath, { bigint: true });
    freeBytes = Number(disk.bavail * disk.bsize);
  } catch {
    // Missing disk telemetry does not invalidate individual target checks.
  }
  return {
    observedAt: new Date(now).toISOString(),
    freeBytes,
    results,
    issues:
      needsDocker && !states
        ? [
            ...(docker?.issues ?? []),
            "Expected OrbStack engine could not be verified",
          ]
        : [],
  };
}
