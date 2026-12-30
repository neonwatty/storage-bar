import { statfsSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { codexActivity } from "./codex.js";
import { imageEntry, type HistorySource } from "./history.js";
import { readActivity } from "./activity.js";
import { configFingerprint, type Config } from "./config.js";
import { inventoryDocker } from "./docker.js";
import { diskLevel, generatedMinimum } from "./model.js";
import { activePaths, beneath, type Command } from "./system.js";
import { discoverWorktrees } from "./worktree-scope.js";
import { inventoryWorktrees } from "./worktree-plan.js";

function disk(config: Config) {
  const state = statfsSync(config.diskPath, { bigint: true });
  const capacityBytes = Number(state.blocks * state.bsize);
  const freeBytes = Number(state.bavail * state.bsize);
  return {
    path: config.diskPath,
    capacityBytes,
    freeBytes,
    level: diskLevel(freeBytes, config.warnFreeGB, config.criticalFreeGB),
  };
}

function checkMounts(
  git: ReturnType<typeof inventoryWorktrees>,
  docker: ReturnType<typeof inventoryDocker>,
) {
  for (const e of git.entries) {
    const root = e.approval?.root ?? e.target;
    if (
      e.decision === "candidate" &&
      (docker.issues.length ||
        docker.binds.some((b) => beneath(root, b) || beneath(b, root)))
    ) {
      e.decision = "hold";
      e.reasons = [
        docker.issues.length
          ? "Docker inventory incomplete"
          : "Docker bind mount overlaps checkout",
      ];
      e.estimatedBytes = null;
      delete e.approval;
      delete e.worktreeIdentity;
    }
  }
}

function collectWorktrees(
  config: Config,
  run: Command,
  now: number,
  only?: ReadonlySet<string>,
) {
  const active = config.repositories.length
    ? activePaths(run)
    : new Set<string>();
  const discovery = discoverWorktrees(config, run);
  const activity = !config.repositories.length
    ? []
    : config.activityFile
      ? readActivity(config.activityFile, now)
      : codexActivity(
          config,
          join(homedir(), ".codex"),
          now,
          discovery.activityRoots,
        );
  const git = inventoryWorktrees(
    config,
    run,
    now,
    active,
    activity,
    only,
    discovery,
  );
  return { git, active, activity };
}

export function report(
  config: Config,
  run: Command,
  now: number,
  previous?: HistorySource,
  only?: ReadonlySet<string>,
) {
  const docker = inventoryDocker(config, run, now, previous);
  const { git, active, activity } = collectWorktrees(config, run, now, only);
  checkMounts(git, docker);
  const issues = [...git.issues, ...docker.issues];
  if (!active) issues.push("Running process inventory unavailable");
  if (!activity) issues.push("Chat activity snapshot unavailable or stale");
  let space = null;
  try {
    space = disk(config);
  } catch {
    issues.push(`Disk inventory unavailable for ${config.diskPath}`);
  }
  const entries = [...git.entries, ...docker.entries];
  for (const row of docker.dockerHistory?.objects ?? []) {
    if (row.kind !== "image") continue;
    const entry = imageEntry(row);
    if (issues.length) {
      row.review = false;
      entry.decision = "hold";
      entry.reasons = ["Scan incomplete"];
    }
    entries.push(entry);
  }
  return {
    mode: "plan",
    schemaVersion: 2,
    reviewPolicy: {
      configFingerprint: configFingerprint(config),
      liveCodex: config.activityFile === null,
    },
    dockerHistory: docker.dockerHistory,
    activity: {
      available: !!activity,
      paths: activity ? new Set(activity.map((x) => x.path)).size : 0,
      interpretation: `completed and failed automation ${config.generatedDays}d, human or unattributed ${generatedMinimum(config.generatedDays, false)}d, worktrees ${config.worktreeDays}d`,
    },
    observedAt: new Date(now).toISOString(),
    disk: space,
    entries,
    orbStackUsage: docker.usage,
    issues,
  };
}
