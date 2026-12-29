import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  realpathSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import process from "node:process";
import { fileURLToPath, URL } from "node:url";

const cli = fileURLToPath(
  new URL("../dist/maintenance/cli.js", import.meta.url),
);
export function fixture(t) {
  const home = realpathSync(mkdtempSync(join(tmpdir(), "storage-proposal-")));
  t.after(() => rmSync(home, { recursive: true, force: true }));
  const path = join(home, "status.json");
  function write(data) {
    writeFileSync(path, JSON.stringify(data), { mode: 0o600 });
  }
  function run(code, ...args) {
    const result = spawnSync(
      process.execPath,
      [cli, ...args, "--snapshot", path],
      {
        encoding: "utf8",
        cwd: home,
        env: { HOME: home },
      },
    );
    assert.equal(result.stderr, "");
    assert.equal(result.status, code, result.stdout);
    return JSON.parse(result.stdout);
  }
  return { home, path, run, write };
}

export function record(home, child, other, id) {
  const sentinels = [
    join(home, "Receipts", id + ".json"),
    join(home, "claims", "approval.used"),
    join(home, "schedule.plist"),
    join(home, "policy.json"),
    join(child.target, "generated"),
    join(other.target, "installed"),
  ];
  for (const path of sentinels) {
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, "unchanged");
  }
  return () =>
    [
      home,
      ...readdirSync(home, { recursive: true })
        .sort()
        .map((name) => join(home, name)),
    ].map((path) => {
      const info = statSync(path, { bigint: true });
      return [
        path,
        info.ino,
        info.ctimeNs,
        info.mtimeNs,
        info.isDirectory() ? null : readFileSync(path),
      ];
    });
}

export function partialReceipt(home, id, observedAt) {
  return {
    id,
    date: observedAt,
    results: [
      {
        resource: "generated-output",
        target: join(home, "prior/.next"),
        status: "removed",
        detail: null,
      },
      {
        resource: "worktree",
        target: join(home, "previous"),
        covered: [join(home, "previous/.next")],
        status: "unverified",
        detail: "Interrupted",
      },
    ],
  };
}
