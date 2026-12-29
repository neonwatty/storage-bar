import { closeSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import { isDeepStrictEqual } from "node:util";
import { activityForTree } from "./activity.js";
import type {
  BatchTarget,
  CacheScope,
  CacheStatus,
  CacheTarget,
} from "./cache-selection.js";
import { absent, pendingCache, removeCache } from "./cache-staging.js";
import { codexActivity } from "./codex.js";
import { type Config, loadConfig } from "./config.js";
import { dependencyHold } from "./dependencies.js";
import { inventoryDocker } from "./docker.js";
import { git, inspectCheckout, worktrees } from "./git-inventory.js";
import { identity, inspectFiles } from "./identity.js";
import { dayMs } from "./model.js";
import { report } from "./report.js";
import { removeWorktree } from "./worktree-removal.js";
import { acquireInventoryLock } from "./scan-lock.js";
import {
  activePaths,
  canonicalDir,
  beneath,
  type Command,
  lockedInventoryCommand,
} from "./system.js";

function unchangedCheckout(row: CacheTarget, config: Config, run: Command) {
  const { root, head } = row.approval;
  const trees = config.repositories.flatMap((repo) =>
    worktrees(run, repo.path),
  );
  const current = trees.filter((tree) => tree.path === root);
  if (
    current.length !== 1 ||
    current[0]!.main ||
    current[0]!.guarded ||
    current[0]!.head !== head ||
    trees.some((t) => t.path !== root && beneath(t.path, root))
  )
    return false;
  const commit = git(run, root, "rev-parse", "HEAD");
  const ignored = git(run, root, "check-ignore", "-q", "--", row.target);
  const tracked = git(run, root, "ls-files", "-z", "--", row.target);
  const facts = inspectCheckout(run, root);
  return (
    commit.status === 0 &&
    commit.output.trim() === head &&
    ignored.status === 0 &&
    tracked.status === 0 &&
    !tracked.output &&
    facts.lastActivity !== null &&
    facts.lastActivity <= Date.parse(row.lastActivityAt!) &&
    !facts.changed &&
    !facts.untracked &&
    !facts.hasSubmodules &&
    !facts.operationInProgress &&
    facts.generated.includes(row.target)
  );
}

function stillIdle(
  row: BatchTarget,
  config: Config,
  run: Command,
  engine: string,
) {
  const root = row.resource === "worktree" ? row.target : row.approval.root;
  const now = Date.now();
  const activity = codexActivity(config, join(homedir(), ".codex"), now);
  const chat = activityForTree(activity, root);
  if (
    !activity ||
    chat.protected ||
    chat.automated !== (row.activityKind === "automated") ||
    (chat.lastActivity ?? 0) > Date.parse(row.lastActivityAt!)
  )
    return false;
  const docker = inventoryDocker(config, run, now);
  if (
    docker.issues.length ||
    docker.dockerHistory?.engineId !== engine ||
    docker.binds.some((b) => beneath(b, root) || beneath(root, b))
  )
    return false;
  const paths = activePaths(run);
  return paths !== null && ![...paths].some((p) => beneath(p, root));
}

function authorized(scope: CacheScope) {
  if (scope.mode === "standard") return true;
  try {
    return scope.authorized?.() === true;
  } catch {
    return false;
  }
}

function attempt(
  scope: CacheScope,
  row: BatchTarget,
  run: Command,
): CacheStatus {
  const start = Date.now();
  const readPolicy = () => loadConfig(scope.configPath, scope.mode);
  const config = readPolicy();
  const root = row.resource === "worktree" ? row.target : row.approval.root;
  const { rootId } =
    row.resource === "worktree" ? row.worktreeIdentity : row.approval;
  const approved = () => {
    if (!authorized(scope)) return false;
    const now = Date.now();
    return (
      now >= start &&
      now - start <= 60_000 &&
      start >= scope.observed &&
      now - scope.observed <= dayMs &&
      isDeepStrictEqual(config, readPolicy())
    );
  };
  if (!config.orbStack || config.activityFile || !approved()) return "held";
  const fresh = report(config, run, start, undefined, new Set([root]));
  if (
    fresh.issues.length ||
    fresh.reviewPolicy.configFingerprint !== scope.policy ||
    fresh.dockerHistory?.engineId !== scope.engine ||
    !fresh.entries.some(
      (e) =>
        e.resource === "worktree" &&
        e.target === root &&
        e.project === row.project,
    ) ||
    identity(root) !== rootId
  )
    return "held";
  const matches = fresh.entries.filter((e) => e.target === row.target);
  if (row.resource === "worktree") {
    if (
      matches.length !== 1 ||
      !isDeepStrictEqual(matches[0], row) ||
      !stillIdle(row, config, run, scope.engine)
    )
      return "held";
    return removeWorktree(run, config, row, scope, approved);
  }
  return attemptCache(row, config, run, scope, matches, approved);
}

function attemptCache(
  row: CacheTarget,
  config: Config,
  run: Command,
  scope: CacheScope,
  matches: ReturnType<typeof report>["entries"],
  approved: () => boolean,
): CacheStatus {
  const { root, fingerprint } = row.approval;
  if (!canonicalDir(dirname(row.target))) return "held";
  if (pendingCache(row.target)) return "unverified";
  if (!matches.length && absent(row.target)) return "alreadyRemoved";
  if (
    matches.length !== 1 ||
    !isDeepStrictEqual(matches[0], row) ||
    !stillIdle(row, config, run, scope.engine) ||
    !unchangedCheckout(row, config, run) ||
    inspectFiles(root).fingerprint !== fingerprint ||
    !approved()
  )
    return "held";
  try {
    const tree = { path: root, head: row.approval.head };
    return removeCache(
      row,
      () => !dependencyHold(run, tree, row.target) && approved(),
    );
  } catch {
    // A failure after entering the mutation path is never a clean hold.
    return "unverified";
  }
}

export function recheckAndRemove(
  scope: CacheScope,
  row: BatchTarget,
): CacheStatus {
  let fd: number | undefined;
  try {
    fd = acquireInventoryLock(() => {
      throw new Error("Inventory in use");
    });
    return attempt(scope, row, lockedInventoryCommand(fd));
  } catch {
    // Missing evidence, unreadable metadata and lock contention all fail closed.
    return "held";
  } finally {
    if (fd !== undefined) closeSync(fd);
  }
}
