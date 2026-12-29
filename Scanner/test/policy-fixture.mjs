import fs from "node:fs";
import { randomUUID } from "node:crypto";
import { tmpdir } from "node:os";
import { basename, join } from "node:path";
import process from "node:process";
import { resolveConfig } from "../dist/maintenance/config.js";
import { policySettings, revisedPolicy } from "../dist/maintenance/policy.js";
import { acquireInventoryLock } from "../dist/maintenance/scan-lock.js";

function privateFile(path) {
  const info = fs.lstatSync(path);
  if (
    !info.isFile() ||
    info.uid !== process.geteuid() ||
    info.nlink !== 1 ||
    (info.mode & 0o777) !== 0o600
  )
    throw new Error("Unsafe fixture policy");
  return fs.readFileSync(path, "utf8");
}

// Restrict the synchronous writer to the fixture's inventory lock. Child
// scans receive this same directory, even when run with a different HOME.
function lock(directory) {
  const key = "STORAGEBAR_SCAN_LOCK_DIRECTORY";
  const previous = process.env[key];
  try {
    process.env[key] = directory;
    return acquireInventoryLock(() => {
      throw new Error("Inventory in use");
    });
  } finally {
    if (previous === undefined) delete process.env[key];
    else process.env[key] = previous;
  }
}

// No path argument. Only this test-only factory creates a writable store.
export function policyFixture(t, source, mode = "standard") {
  const root = fs.realpathSync(
    fs.mkdtempSync(join(tmpdir(), "storagebar-policy-")),
  );
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const path = join(root, "policy.json");
  const initial = policySettings(resolveConfig(source, mode));
  const copy = revisedPolicy(
    source,
    initial.configFingerprint,
    initial.editable,
    mode,
  );
  fs.writeFileSync(path, JSON.stringify(copy), options);
  return openFixture(root);
}

const options = { flag: "wx", mode: 0o600, flush: true };

// Only the signed rehearsal reopens a store. Its fixed binding lives in the
// worker payload and must match the private directory beside the staged app.
export function openFixture(root, check = () => {}) {
  const staged =
    /\/storage-apply-[A-Za-z0-9]{6}\/\.config\/engineering-managers$/.test(
      root,
    );
  if (!staged && !/^storagebar-policy-[A-Za-z0-9]{6}$/.test(basename(root)))
    throw new Error("Invalid fixture name");
  const path = join(root, staged ? "maintenance.json" : "policy.json");
  const lockDirectory = join(root, "locks");
  const identity = fs.lstatSync(root);
  function read() {
    const dir = fs.lstatSync(root);
    if (
      !dir.isDirectory() ||
      dir.dev !== identity.dev ||
      dir.ino !== identity.ino ||
      dir.uid !== process.geteuid() ||
      (dir.mode & 0o777) !== 0o700 ||
      fs.realpathSync(root) !== root
    )
      throw new Error("Unsafe fixture directory");
    const raw = privateFile(path);
    const document = JSON.parse(raw);
    check(document);
    const config = resolveConfig(document);
    if (!config.policyRevision) throw new Error("Missing policy revision");
    return { raw, document, snapshot: policySettings(config) };
  }
  function save(expected, edit) {
    read();
    const pending = join(root, randomUUID() + ".pending");
    const fd = lock(lockDirectory);
    try {
      const { raw, document } = read();
      const next = revisedPolicy(document, expected, edit);
      check(next);
      const bytes = JSON.stringify(next);
      fs.writeFileSync(pending, bytes, options);
      if (privateFile(pending) !== bytes || read().raw !== raw)
        throw new Error("Incomplete or conflicting edit");
      fs.renameSync(pending, path);
      return read().snapshot;
    } finally {
      fs.closeSync(fd);
      fs.rmSync(pending, { force: true });
    }
  }
  return { path, lockDirectory, read: () => read().snapshot, save };
}
