import {
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  renameSync,
  rmdirSync,
  unlinkSync,
  writeFileSync,
} from "node:fs";
import { basename, dirname, join } from "node:path";
import type { CacheStatus, WorktreeTarget } from "./cache-selection.js";
import { absent, discardInventory } from "./cache-staging.js";
import { registrationEvidence } from "./entry.js";
import { git } from "./git-inventory.js";
import { identity, inspectFiles } from "./identity.js";
import { canonicalDir, type Command } from "./system.js";

type Registration = ReturnType<typeof registrationEvidence>;

interface Attempt {
  run: Command;
  row: WorktreeTarget;
  directory: string;
  registration: Registration;
  approved: () => boolean;
  idle: (stage: string) => boolean;
  clean: (path: string) => boolean;
  reachable: () => boolean;
  verified: (expected?: string, physical?: string) => boolean;
}

type Moved = Attempt & { registrationId: string };

const prefix = ".storagebar-worktree-";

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

function stagePaths(target: string) {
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
type Stage = ReturnType<typeof stagePaths>;

function sameData({ row, registration }: Attempt, path: string) {
  return (
    identity(path) === row.worktreeIdentity.rootId &&
    lstatSync(path, { bigint: true }).mtimeNs === registration.rootMtime &&
    inspectFiles(path, true, row.target).fingerprint ===
      row.worktreeIdentity.fingerprint
  );
}

// This reversal is allowed only before unregistering. Reserve the old name
// exclusively. Git refuses a nonempty destination, including a resumed build.
function restore(attempt: Attempt, stage: Stage): CacheStatus {
  const { run, row, verified, directory, registration } = attempt;
  if (
    !stage.intact() ||
    !absent(row.target) ||
    !verified(stage.moved) ||
    registrationEvidence(directory, stage.moved).stable !== registration.stable
  )
    return "unverified";
  const before = inspectFiles(stage.moved, true, row.target).fingerprint;
  mkdirSync(row.target, { mode: 0o700 });
  const result = git(
    run,
    row.project,
    "worktree",
    "move",
    "--",
    stage.moved,
    stage.parent,
  );
  if (
    result.status !== 0 ||
    !verified(row.target) ||
    registrationEvidence(directory, row.target).stable !==
      registration.stable ||
    inspectFiles(row.target).fingerprint !== before ||
    !stage.intact() ||
    !absent(stage.moved)
  )
    return "unverified";
  rmdirSync(stage.slot);
  rmdirSync(stage.root);
  return "held";
}

function fileId(path: string) {
  const file = lstatSync(path, { bigint: true });
  if (!file.isFile() || file.nlink !== 1n)
    throw new Error("Unexpected staging file");
  return [file.dev, file.ino, file.ctimeNs, file.size].join(":");
}

// Nothing in the registered path may be recursively removed by Git. Park
// the entire tree and shield the old private name with an exclusive file.
function park(stage: Stage) {
  renameSync(stage.slot, stage.recovery);
  writeFileSync(stage.slot, "", { flag: "wx", mode: 0o600 });
  const shield = fileId(stage.slot);
  const marker = join(stage.data, ".git");
  const link = fileId(marker);
  const intact = () =>
    stage.intact() &&
    identity(stage.recovery) === stage.slotId &&
    fileId(stage.slot) === shield;
  return { intact, linked: () => intact() && fileId(marker) === link };
}
type Parked = ReturnType<typeof park>;

// Both the moved checkout and the parked copy need fresh evidence. Reread
// the Git proofs after inventory subprocesses, which can take several seconds.
function current(attempt: Moved, stage: Stage, parked?: Parked) {
  const { row, directory, registrationId } = attempt;
  const path = parked ? stage.data : stage.moved;
  try {
    return (
      attempt.idle(stage.root) &&
      (parked ? parked.linked() : attempt.clean(stage.moved)) &&
      attempt.reachable() &&
      attempt.verified(stage.moved, path) &&
      registrationEvidence(directory, path, stage.moved).id ===
        registrationId &&
      stage.intact() &&
      absent(row.target) &&
      sameData(attempt, path) &&
      attempt.approved()
    );
  } catch {
    return false;
  }
}

function unpark(attempt: Attempt, stage: Stage, parked: Parked): CacheStatus {
  if (
    !parked.linked() ||
    !absent(attempt.row.target) ||
    registrationEvidence(attempt.directory, stage.data, stage.moved).stable !==
      attempt.registration.stable ||
    identity(stage.data) !== attempt.row.worktreeIdentity.rootId
  )
    return "unverified";
  unlinkSync(stage.slot);
  if (!absent(stage.slot)) return "unverified";
  renameSync(stage.recovery, stage.slot);
  return restore(attempt, stage);
}

function unregister(attempt: Moved, stage: Stage): CacheStatus {
  const { run, row, directory, approved, verified, reachable } = attempt;
  const parked = park(stage);
  if (!current(attempt, stage, parked)) return unpark(attempt, stage, parked);
  const result = git(run, row.project, "worktree", "remove", "--", stage.moved);
  if (result.status !== 0 || !attempt.idle(stage.root)) return "unverified";

  // Never rely on Git state sampled before lsof or Docker ran. Check it
  // alongside the final fingerprint and again after the last unlink.
  const confirmed = () =>
    reachable() &&
    verified() &&
    absent(directory) &&
    absent(row.target) &&
    parked.intact() &&
    approved();
  discardInventory(
    stage.data,
    // The Git proof and checksum walk can both take time. A process can
    // start reading a tracked file without changing any of its metadata.
    () =>
      confirmed() &&
      parked.linked() &&
      sameData(attempt, stage.data) &&
      attempt.idle(stage.root) &&
      parked.linked() &&
      absent(directory) &&
      absent(row.target) &&
      approved(),
  );
  if (!confirmed() || !absent(stage.data)) return "unverified";
  rmdirSync(stage.recovery);
  unlinkSync(stage.slot);
  rmdirSync(stage.root);
  return absent(row.target) && absent(stage.root) ? "removed" : "unverified";
}

// Git renames the checkout (changing its ctime) and can rewrite both
// pointers in place. Neither directory mtime nor the admin ctime should move.
function expectedMove(
  before: Registration,
  after: Registration,
  start: number,
) {
  // modifiedAt rounds up to milliseconds and Date.now rounds down.
  const end = Date.now() + 1;
  return (
    after.adminTimes === before.adminTimes &&
    after.rootMtime === before.rootMtime &&
    after.pointers.every(
      ({ changed, modified }, index) =>
        changed === before.pointers[index]?.changed ||
        (modified >= start && modified <= end),
    )
  );
}

export function stageCheckout(attempt: Attempt): CacheStatus {
  const { run, row, directory, registration: before } = attempt;
  try {
    const stage = stagePaths(row.target);
    const start = Date.now();
    const move = git(
      run,
      row.project,
      "worktree",
      "move",
      "--",
      row.target,
      stage.moved,
    );
    if (
      move.status !== 0 ||
      !stage.intact() ||
      !absent(row.target) ||
      identity(stage.slot) !== stage.slotId
    )
      return "unverified";
    const registration = registrationEvidence(directory, stage.moved);
    if (registration.stable !== before.stable) return "unverified";
    if (!expectedMove(before, registration, start))
      return restore(attempt, stage);
    const moved = { ...attempt, registrationId: registration.id };
    if (!current(moved, stage)) return restore(attempt, stage);
    return unregister(moved, stage);
  } catch {
    // Never retry or recursively retire recovery data on an ambiguous result.
    return "unverified";
  }
}
