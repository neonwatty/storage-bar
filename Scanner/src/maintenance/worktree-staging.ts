import {
  lstatSync,
  mkdirSync,
  mkdtempSync,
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
import { activePaths, beneath, type Command } from "./system.js";

interface Attempt {
  run: Command;
  row: WorktreeTarget;
  directory: string;
  stable: string;
  approved: () => boolean;
  verified: (expected?: string) => boolean;
}

function stagePaths(target: string) {
  const parent = dirname(target);
  const parentId = identity(parent);
  const root = mkdtempSync(join(parent, ".storagebar-worktree-"));
  const stageId = identity(root);
  const slot = join(root, "slot");
  const recovery = join(root, "recovery");
  mkdirSync(slot, { mode: 0o700 });
  return {
    parent,
    root,
    slot,
    recovery,
    moved: join(slot, basename(target)),
    data: join(recovery, basename(target)),
    intact: () => identity(parent) === parentId && identity(root) === stageId,
  };
}
type Stage = ReturnType<typeof stagePaths>;

function idle(attempt: Attempt, stage: Stage) {
  const open = activePaths(attempt.run);
  const paths = [attempt.row.target, stage.root, attempt.directory];
  return (
    open !== null &&
    ![...open].some((file) => paths.some((root) => beneath(file, root)))
  );
}

function sameData(row: WorktreeTarget, path: string) {
  return (
    identity(path) === row.worktreeIdentity.rootId &&
    inspectFiles(path, true, row.target).fingerprint ===
      row.worktreeIdentity.fingerprint
  );
}

// This reversal is allowed only before unregistering. Reserve the old name
// exclusively. Git refuses a nonempty destination, including a resumed build.
function restore(attempt: Attempt, stage: Stage): CacheStatus {
  const { run, row, verified, directory, stable } = attempt;
  if (
    !stage.intact() ||
    !absent(row.target) ||
    !verified(stage.moved) ||
    registrationEvidence(directory, stage.moved).stable !== stable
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
    registrationEvidence(directory, row.target).stable !== stable ||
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

// Never ask Git to recursively delete the user data. Park the entire tree,
// then block reuse of the registered name with a private, exclusive file.
// Git can now only unregister that exact missing worktree.
function unregister(attempt: Attempt, stage: Stage): CacheStatus {
  const { run, row, directory, stable, approved, verified } = attempt;
  renameSync(stage.slot, stage.recovery);
  writeFileSync(stage.slot, "", { flag: "wx", mode: 0o600 });
  const shield = fileId(stage.slot);
  const marker = join(stage.data, ".git");
  const link = fileId(marker);
  const safe = () =>
    stage.intact() &&
    absent(row.target) &&
    fileId(stage.slot) === shield &&
    fileId(marker) === link &&
    sameData(row, stage.data);
  if (
    !idle(attempt, stage) ||
    registrationEvidence(directory, stage.data, stage.moved).stable !==
      stable ||
    !safe() ||
    !approved()
  )
    return "unverified";
  const result = git(run, row.project, "worktree", "remove", "--", stage.moved);
  if (
    result.status !== 0 ||
    !verified() ||
    !absent(directory) ||
    !idle(attempt, stage) ||
    !approved()
  )
    return "unverified";
  // Capture before the final fingerprint comparison. Only unlink those
  // unchanged entries, child-first. Additions block rmdir and are retained.
  discardInventory(stage.data, safe);
  if (!stage.intact() || fileId(stage.slot) !== shield) return "unverified";
  rmdirSync(stage.recovery);
  unlinkSync(stage.slot);
  rmdirSync(stage.root);
  return absent(row.target) && absent(stage.root) ? "removed" : "unverified";
}

export function stageCheckout(attempt: Attempt): CacheStatus {
  const { run, row, directory, stable, approved, verified } = attempt;
  const stage = stagePaths(row.target);
  try {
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
      !verified(stage.moved) ||
      registrationEvidence(directory, stage.moved).stable !== stable
    )
      return "unverified";
    if (!idle(attempt, stage) || !sameData(row, stage.moved) || !approved())
      return restore(attempt, stage);
    return unregister(attempt, stage);
  } catch {
    // Never retry or recursively retire recovery data on an ambiguous result.
    return "unverified";
  }
}
