import { execFileSync } from "node:child_process";
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { dirname, join } from "node:path";
import process from "node:process";

// Generate one real offline npm package per test process. All source,
// generated archives, npm state and installs live in a disposable HOME.
export function packageFiles(parent, files) {
  const home = mkdtempSync(join(parent, "offline-fixture-"));
  const source = join(home, "source");
  const options = {
    cwd: home,
    timeout: 30_000,
    stdio: ["ignore", "pipe", "pipe"],
    env: {
      HOME: home,
      PATH: dirname(process.execPath) + ":/usr/bin:/bin",
      npm_config_cache: join(home, "npm-cache"),
    },
  };
  const npm = (...args) =>
    execFileSync(
      "npm",
      [...args, "--offline", "--ignore-scripts", "--no-audit", "--no-fund"],
      options,
    );
  try {
    mkdirSync(join(source, "cache"), { recursive: true });
    writeFileSync(
      join(source, "package.json"),
      JSON.stringify({ name: "example", version: "1.0.0" }),
    );
    writeFileSync(join(source, "generated"), "disposable");
    writeFileSync(join(source, "cache/build.js"), "module.exports = 42");
    npm("pack", "./source");
    const dependencies = { example: "file:example-1.0.0.tgz" };
    writeFileSync(
      join(home, "package.json"),
      JSON.stringify({ name: "fixture", version: "1.0.0", dependencies }),
    );
    npm("install");
    return files.map((name) => [name, readFileSync(join(home, name))]);
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
}
