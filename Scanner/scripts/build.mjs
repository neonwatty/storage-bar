import { spawnSync } from "node:child_process";
import { chmodSync, rmSync } from "node:fs";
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
