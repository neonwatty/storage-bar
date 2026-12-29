import {
  lstatSync,
  mkdtempSync,
  readdirSync,
  realpathSync,
  renameSync,
  rmdirSync,
  unlinkSync,
} from "node:fs";
import { basename, dirname, join } from "node:path";
import type { CacheStatus, CacheTarget } from "./cache-selection.js";
import { identity, inspectFiles } from "./identity.js";
import { canonicalDir } from "./system.js";

const prefix = ".storagebar-";

// Missing original paths are ambiguous after a crash during staging.
export function pendingCache(target: string): boolean {
  const parent = dirname(target);
  if (!canonicalDir(parent)) return true;
  return readdirSync(parent).some((name) => name.startsWith(prefix));
}

export function absent(path: string) {
  return lstatSync(path, { throwIfNoEntry: false }) === undefined;
}

// Capture the private staging tree before validating its content fingerprint.
// Delete only these entries, in child-first order. New children prevent rmdir.
function inventory(path: string) {
  const device = lstatSync(path, { bigint: true }).dev;
  const entries = [];
  const pending = [path];
  for (let file = pending.pop(); file; file = pending.pop()) {
    const stat = lstatSync(file, { bigint: true });
    if (stat.dev !== device) throw new Error("Mount changed");
    entries.push({ file, stat });
    if (stat.isDirectory()) {
      if (realpathSync(file) !== file) throw new Error("Directory changed");
      for (const name of readdirSync(file)) pending.push(join(file, name));
    } else if (!stat.isFile() && !stat.isSymbolicLink()) {
      throw new Error("Unexpected cache contents");
    }
  }
  return entries.reverse();
}

function discard(staged: string, row: CacheTarget) {
  const proof = row.approval;
  discardInventory(
    staged,
    () =>
      identity(staged) === proof.targetId &&
      inspectFiles(staged, false, row.target).fingerprint ===
        proof.outputFingerprint,
  );
}

export function discardInventory(staged: string, matches: () => boolean) {
  const entries = inventory(staged);
  if (!matches()) throw new Error("Staged directory changed");
  for (const { file, stat } of entries) {
    if (realpathSync(dirname(file)) !== dirname(file))
      throw new Error("Directory changed");
    const current = lstatSync(file, { bigint: true });
    if (
      current.dev !== stat.dev ||
      current.ino !== stat.ino ||
      current.birthtimeNs !== stat.birthtimeNs ||
      current.mode !== stat.mode
    )
      throw new Error("Entry changed");
    if (current.isDirectory()) rmdirSync(file);
    else {
      if (
        current.size !== stat.size ||
        current.mtimeNs !== stat.mtimeNs ||
        current.ctimeNs !== stat.ctimeNs
      )
        throw new Error("File changed");
      unlinkSync(file);
    }
  }
}

// Pin the parent with cwd. Never recursively remove the reviewed pathname:
// a build can recreate it immediately after the move. A failed verification
// leaves the private staging directory in the checkout for reconciliation.
export function removeCache(
  row: CacheTarget,
  stillApproved: () => boolean,
): CacheStatus {
  const { target, approval } = row;
  const parent = dirname(target);
  const parentId = identity(parent);
  const saved = process.cwd();
  const sameParent = () =>
    realpathSync(".") === parent &&
    identity(parent) === parentId &&
    identity(approval.root) === approval.rootId;
  let moved = false;
  try {
    process.chdir(parent);
    if (
      !sameParent() ||
      identity(target) !== approval.targetId ||
      lstatSync(target).dev !== lstatSync(".").dev ||
      !stillApproved()
    )
      return "held";
    const staging = mkdtempSync(prefix);
    const staged = join(parent, staging, "pending");
    try {
      if (!sameParent() || identity(target) !== approval.targetId)
        return "held";
      renameSync(basename(target), join(staging, "pending"));
      moved = true;
      if (!sameParent() || identity(staged) !== approval.targetId)
        return "unverified";
      discard(staged, row);
    } finally {
      if (!moved || absent(staged)) rmdirSync(staging);
    }
    return sameParent() && absent(target) && absent(join(parent, staging))
      ? "removed"
      : "unverified";
  } catch {
    return moved ? "unverified" : "error";
  } finally {
    process.chdir(saved);
  }
}
