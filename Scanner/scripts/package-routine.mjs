import { copyFileSync, mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { URL } from "node:url";

// Static closure of report(), resolveConfig() and the one-message bridge.
// Excludes CLI, cleanup, pilot and fixture entry points even in a dirty dist.
const modules = [
  "activity",
  "codex",
  "config",
  "dependencies",
  "docker",
  "docker-time",
  "entry",
  "git-inventory",
  "history",
  "identity",
  "model",
  "npm-tar",
  "report",
  "routine-scan",
  "system",
  "worktree-plan",
  "worktree-scope",
];

export function packageRoutine(root) {
  const scanner = join(
    root,
    "StorageBar.app/Contents/XPCServices/StorageBarRoutineWorker.xpc/Contents/Resources/Scanner",
  );
  mkdirSync(scanner, { recursive: true });
  writeFileSync(join(scanner, "package.json"), '{"type":"module"}\n', {
    flag: "wx",
  });
  for (const name of modules) {
    const source = new URL(
      "../dist/maintenance/" + name + ".js",
      import.meta.url,
    );
    copyFileSync(source, join(scanner, name + ".js"));
  }
  return scanner;
}
