import {
  lstatSync,
  mkdirSync,
  renameSync,
  rmdirSync,
  unlinkSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";
import type { CacheStatus, WorktreeTarget } from "./cache-selection.js";
import { absent, discardInventory } from "./cache-staging.js";
import { registrationEvidence } from "./entry.js";
import { git } from "./git-inventory.js";
import { identity, inspectFiles } from "./identity.js";
import type { Command } from "./system.js";
import {
  stagePaths,
  retireEmpty,
  recoveryMarker,
  type Stage,
} from "./worktree-paths.js";

type Registration = ReturnType<typeof registrationEvidence>;

interface Attempt {
  run: Command;
  row: WorktreeTarget;
  directory: string;
  registration: Registration;
  approved: () => boolean;
  evidence: () => string;
  idle: (stage: string) => boolean;
  clean: (path: string) => boolean;
  reachable: () => boolean;
  verified: (expected?: string, physical?: string) => boolean;
}

type Moved = Attempt & { registrationId: string; rootCtime: bigint };

export { pendingWorktree } from "./worktree-paths.js";

function sameData({ row, registration, rootCtime }: Moved, path: string) {
  const root = lstatSync(path, { bigint: true });
  return (
    identity(path) === row.worktreeIdentity.rootId &&
    root.mtimeNs === registration.rootMtime &&
    root.ctimeNs === rootCtime &&
    root.mode === registration.rootMode &&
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
function park(stage: Stage, row: WorktreeTarget) {
  renameSync(stage.slot, stage.recovery);
  writeFileSync(
    stage.slot,
    recoveryMarker(stage, row.target, row.worktreeIdentity.rootId),
    { flag: "wx", mode: 0o600, flush: true },
  );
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
  const parked = park(stage, row);
  if (!current(attempt, stage, parked)) return unpark(attempt, stage, parked);
  const result = git(run, row.project, "worktree", "remove", "--", stage.moved);
  if (result.status !== 0 || !attempt.idle(stage.root)) return "unverified";

  // Compare on-disk evidence across the Git and activity subprocesses,
  // then verify Git again after discard. These samples cannot lock out
  // another writer. Only the isolated fixture is supported.
  const confirmed = () =>
    reachable() &&
    verified() &&
    absent(directory) &&
    absent(row.target) &&
    parked.intact() &&
    approved();
  const evidence = attempt.evidence();
  discardInventory(
    stage.data,
    // The Git proof and metadata walk can both take time. A process can
    // start reading a tracked file without changing any of its metadata.
    () =>
      confirmed() &&
      parked.linked() &&
      sameData(attempt, stage.data) &&
      attempt.idle(stage.root) &&
      evidence === attempt.evidence() &&
      sameData(attempt, stage.data) &&
      parked.linked() &&
      absent(directory) &&
      absent(row.target) &&
      approved(),
  );
  if (!confirmed() || !absent(stage.data) || evidence !== attempt.evidence())
    return "unverified";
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
    after.rootMode === before.rootMode &&
    after.pointers.every(
      ({ changed, modified }, index) =>
        changed === before.pointers[index]?.changed ||
        (modified >= start && modified <= end),
    )
  );
}

function moveCheckout(attempt: Attempt, stage: Stage): CacheStatus {
  const { run, row, directory, registration: before } = attempt;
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
    identity(stage.slot) !== stage.slotId ||
    identity(stage.moved) !== row.worktreeIdentity.rootId
  )
    return "unverified";
  const registration = registrationEvidence(directory, stage.moved);
  if (registration.stable !== before.stable) return "unverified";
  if (!expectedMove(before, registration, start))
    return restore(attempt, stage);
  const moved = {
    ...attempt,
    registrationId: registration.id,
    rootCtime: registration.rootCtime,
  };
  if (!current(moved, stage)) return restore(attempt, stage);
  return unregister(moved, stage);
}

export function stageCheckout(attempt: Attempt): CacheStatus {
  const { row } = attempt;
  try {
    const stage = stagePaths(row.target);
    let status: CacheStatus;
    try {
      status = moveCheckout(attempt, stage);
    } finally {
      // Either Git move can throw or report a misleading exit status. Only
      // retire a proven empty reservation beside the original checkout.
      if (!absent(row.target))
        retireEmpty(stage, row.target, row.worktreeIdentity.rootId);
    }
    return status === "held" && !absent(stage.root) ? "unverified" : status;
  } catch {
    // Never retry or recursively retire recovery data on an ambiguous result.
    return "unverified";
  }
}
