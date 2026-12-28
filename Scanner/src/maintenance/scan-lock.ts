import {
  closeSync,
  constants,
  fstatSync,
  lstatSync,
  mkdirSync,
  openSync,
} from "node:fs";
import { createRequire } from "node:module";
import { homedir } from "node:os";
import { isAbsolute, join } from "node:path";

type LockBinding = { acquire(fd: number, wait: boolean): boolean };
const loadNative = createRequire(import.meta.url);

export function acquireInventoryLock(onWait: () => void): number {
  const directory =
    process.env.STORAGEBAR_SCAN_LOCK_DIRECTORY ??
    join(homedir(), ".local", "state", "storagebar");
  if (!isAbsolute(directory))
    throw new Error("Invalid inventory lock directory");
  mkdirSync(directory, { recursive: true, mode: 0o700 });
  const owner = process.geteuid?.();
  const dir = lstatSync(directory);
  if (!dir.isDirectory() || dir.uid !== owner || (dir.mode & 0o077) !== 0) {
    throw new Error("Inventory lock directory must be private");
  }
  const fd = openSync(
    join(directory, "inventory.lock"),
    constants.O_CREAT |
      constants.O_NOFOLLOW |
      constants.O_RDWR |
      constants.O_NONBLOCK,
    0o600,
  );
  try {
    const file = fstatSync(fd);
    if (
      !file.isFile() ||
      file.uid !== owner ||
      file.nlink !== 1 ||
      (file.mode & 0o077) !== 0
    ) {
      throw new Error("Invalid inventory lock file");
    }
    const binding = loadNative("./scan-lock.node") as LockBinding;
    if (!binding.acquire(fd, false)) {
      onWait();
      binding.acquire(fd, true);
    }
    return fd;
  } catch (error) {
    closeSync(fd);
    throw error;
  }
}
