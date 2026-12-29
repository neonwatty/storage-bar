import { createHash } from "node:crypto";
import {
  lstatSync,
  readFileSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  rmdirSync,
} from "node:fs";
import { basename, dirname, join } from "node:path";
import { absent } from "./cache-staging.js";
import { identity } from "./identity.js";
import { canonicalDir } from "./system.js";

const prefix = ".storagebar-worktree-";

function digest(value: string) {
  return createHash("sha256").update(value).digest("hex");
}

function seal(root: string, recovery: string, keys: string) {
  return (
    keys +
    digest(JSON.stringify([root, identity(root), identity(recovery), keys]))
  );
}

// Retain the association even if the last unlink succeeded but verification
// failed. This marker can narrow a status lookup only. It grants no authority.
export function recoveryMarker(stage: Stage, target: string, original: string) {
  return seal(stage.root, stage.recovery, digest(target) + digest(original));
}

function unrelatedRecovery(
  root: string,
  recovery: string,
  target: string,
  original?: string,
) {
  if (!original || readdirSync(root).length !== 2) return false;
  const shield = join(root, "slot");
  const info = lstatSync(shield);
  if (!info.isFile() || info.nlink !== 1 || info.size !== 192) return false;
  const text = readFileSync(shield, "utf8");
  const keys = text.slice(0, 128);
  return (
    /^[a-f0-9]{128}$/.test(keys) &&
    !keys.startsWith(digest(target)) &&
    !keys.endsWith(digest(original)) &&
    text === seal(root, recovery, keys)
  );
}

// An absent original path and even a removed Git registration are compatible
// with interrupted work. Treat unreadable or ambiguous staging as unresolved.
export function pendingWorktree(target: string, rootId?: string) {
  const parent = dirname(target);
  if (!canonicalDir(parent)) return true;
  for (const name of readdirSync(parent)) {
    if (!name.startsWith(prefix)) continue;
    const root = join(parent, name);
    const recovery = join(root, "recovery");
    const folder = absent(recovery) ? join(root, "slot") : recovery;
    if (!canonicalDir(folder)) return true;
    // The marker follows the attempted checkout even if its contents move
    // or new children arrive. Never infer ownership from a stray entry.
    if (folder === recovery) {
      if (!unrelatedRecovery(root, recovery, target, rootId)) return true;
      // A valid marker for another checkout isolates its late writes. Still
      // reject a contradictory checkout identity. Never follow a link.
      for (const entry of readdirSync(recovery, { withFileTypes: true })) {
        if (
          entry.isDirectory() &&
          identity(join(recovery, entry.name)) === rootId
        )
          return true;
      }
      continue;
    }
    const names = readdirSync(folder);
    if (
      names.length !== 1 ||
      names[0] === basename(target) ||
      identity(join(folder, names[0]!)) === rootId
    )
      return true;
  }
  return false;
}

export function stagePaths(target: string) {
  const parent = dirname(target);
  const parentId = identity(parent);
  const root = mkdtempSync(join(parent, prefix));
  const stageId = identity(root);
  const slot = join(root, "slot");
  const recovery = join(root, "recovery");
  const intact = () =>
    identity(parent) === parentId && identity(root) === stageId;
  try {
    mkdirSync(slot, { mode: 0o700 });
  } catch (error) {
    // No Git operation was attempted. Retire only the empty private root
    // we just made. Never recurse or remove a replacement or unknown slot.
    if (intact()) rmdirSync(root);
    throw error;
  }
  return {
    parent,
    root,
    slot,
    recovery,
    slotId: identity(slot),
    moved: join(slot, basename(target)),
    data: join(recovery, basename(target)),
    intact,
  };
}
export type Stage = ReturnType<typeof stagePaths>;

// Only retire the empty reservation after a no-effect move. Preserve a
// partial move, replacement or any unexpected contents for reconciliation.
export function retireEmpty(stage: Stage, target: string, original: string) {
  if (
    stage.intact() &&
    identity(target) === original &&
    identity(stage.slot) === stage.slotId &&
    absent(stage.recovery) &&
    readdirSync(stage.slot).length === 0 &&
    readdirSync(stage.root).length === 1
  ) {
    rmdirSync(stage.slot);
    if (stage.intact()) rmdirSync(stage.root);
  }
}
