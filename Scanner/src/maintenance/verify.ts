import { lstatSync, statfsSync } from "node:fs";
import { pendingCache } from "./cache-staging.js";
import type { Config } from "./config.js";
import { inventoryDocker } from "./docker.js";
import { worktrees } from "./git-inventory.js";
import { projectIdentity } from "./entry.js";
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

function verifyGit(row: ReviewTarget, run: Command): Result {
  if (row.bucket === "cache" && pendingCache(row.target)) return "unverified";
  if (present(row.target)) return "present";
  if (!row.project || !present(row.project)) return "unverified";
  if (
    row.bucket === "worktree" &&
    projectIdentity(run, row.project) !== row.projectId
  )
    return "unverified";
  if (
    row.bucket === "worktree" &&
    worktrees(run, row.project).some((tree) => tree.path === row.target)
  )
    return "present";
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
        status = verifyGit(row, run);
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
