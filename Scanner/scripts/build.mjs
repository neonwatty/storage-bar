import { spawnSync } from "node:child_process";
import { chmodSync, realpathSync, rmSync } from "node:fs";
import { dirname, join } from "node:path";
import process, { execPath } from "node:process";
import { fileURLToPath, URL } from "node:url";

const root = new URL("../", import.meta.url);
rmSync(new URL("dist/", root), { recursive: true, force: true });
const build = spawnSync(
  execPath,
  [fileURLToPath(new URL("node_modules/typescript/bin/tsc", root))],
  { cwd: root, stdio: "inherit" },
);
if (build.error) throw build.error;
if (build.status !== 0) process.exit(build.status ?? 1);
chmodSync(new URL("dist/maintenance/cli.js", root), 0o755);
const headers = join(
  dirname(dirname(realpathSync(execPath))),
  "include",
  "node",
);
const native = spawnSync(
  "xcrun",
  [
    "clang",
    "-arch",
    process.arch === "x64" ? "x86_64" : process.arch,
    "-bundle",
    "-undefined",
    "dynamic_lookup",
    "-Wall",
    "-Wextra",
    "-Werror",
    "-I",
    headers,
    "native/scan-lock.c",
    "-o",
    "dist/maintenance/scan-lock.node",
  ],
  { cwd: root, stdio: "inherit" },
);
if (native.error) throw native.error;
if (native.status !== 0) process.exit(native.status ?? 1);
