import { homedir } from "node:os";
import { join } from "node:path";
import { activityForTree } from "./activity.js";
import type { BatchTarget } from "./cache-selection.js";
import { codexActivity } from "./codex.js";
import type { Config } from "./config.js";
import { inventoryDocker } from "./docker.js";
import { activePaths, beneath, type Command } from "./system.js";

// A moved tree can still be in use under its reviewed path. Include its
// entire private staging area and Git administration directory in every read.
export function stillIdle(
  row: BatchTarget,
  config: Config,
  run: Command,
  engine: string,
  privatePaths: string[] = [],
) {
  const root = row.resource === "worktree" ? row.target : row.approval.root;
  const roots = [root, ...privatePaths];
  const noOpenFiles = () => {
    const open = activePaths(run);
    return (
      open !== null &&
      ![...open].some((file) => roots.some((path) => beneath(file, path)))
    );
  };
  // Check a relocated checkout immediately, then always sample processes
  // last. A reader can open an existing file during Docker or chat inventory
  // without changing the reviewed fingerprint.
  if (privatePaths.length && !noOpenFiles()) return false;
  const docker = inventoryDocker(config, run, Date.now());
  if (
    docker.issues.length ||
    docker.dockerHistory?.engineId !== engine ||
    docker.binds.some((bind) =>
      roots.some((path) => beneath(bind, path) || beneath(path, bind)),
    )
  )
    return false;
  const activity = codexActivity(
    config,
    join(homedir(), ".codex"),
    Date.now(),
    roots,
  );
  if (!activity) return false;
  const chat = activityForTree(activity, root);
  return (
    !chat.protected &&
    chat.automated === (row.activityKind === "automated") &&
    (chat.lastActivity ?? 0) <= Date.parse(row.lastActivityAt!) &&
    privatePaths.every((path) => {
      const extra = activityForTree(activity, path);
      return !extra.protected && extra.lastActivity === null;
    }) &&
    noOpenFiles()
  );
}
