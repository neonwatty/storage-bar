import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import process from "node:process";
import { test } from "node:test";
import { fileURLToPath, URL } from "node:url";
import { fixture } from "./cache-fixture.mjs";

function scheduled(f) {
  const folder = join(f.env.HOME, "daily");
  const entry = fileURLToPath(new URL("../daily.mjs", import.meta.url));
  execFileSync(
    process.execPath,
    [entry, "--config", f.configPath, "--report-dir", folder],
    { env: f.env, stdio: "pipe" },
  );
  const files = readdirSync(folder);
  assert.equal(files.length, 1);
  return JSON.parse(readFileSync(join(folder, files[0]), "utf8"));
}

test("manual and daily reports honor worktree folders and protections", (t) => {
  const f = fixture(t, "separate");
  const base = f.env.HOME;
  const repo = join(base, "repo");
  const second = join(base, "second project");
  const save = (worktreeRoots, protectedPaths) =>
    writeFileSync(
      f.configPath,
      JSON.stringify({
        repositories: [{ path: repo, worktreeRoots, publishedRef: null }],
        protectedPaths,
        orbStack: true,
      }),
    );
  save([f.path], []);
  for (const report of [f.scan(), scheduled(f)]) {
    assert.deepEqual(report.issues, []);
    assert.deepEqual(
      report.entries.filter((row) => row.approval).map((row) => row.target),
      [f.target],
    );
    assert.deepEqual(
      report.entries.find((row) => row.target === second).reasons,
      ["Outside allowed worktree roots"],
    );
  }
  save([f.path, second], [f.path]);
  const changed = f.scan();
  assert.deepEqual(
    changed.entries.find((row) => row.target === f.path).reasons,
    ["Protected path"],
  );
  assert.deepEqual(
    changed.entries.filter((row) => row.approval).map((row) => row.target),
    [join(second, ".next-local")],
  );
  save([], []);
  assert.equal(
    f.scan().entries.some((row) => row.approval),
    false,
  );
  for (const target of f.targets) assert.ok(existsSync(target));
});

test("empty scope retains capacity without Git, Docker or open-file inventory", (t) => {
  const f = fixture(t, "separate");
  for (const name of ["git", "docker", "lsof"]) {
    writeFileSync(
      join(f.env.HOME, name),
      '#!/bin/sh\ntouch "$HOME/invoked"\nexit 1\n',
      {
        mode: 0o700,
      },
    );
  }
  writeFileSync(
    f.configPath,
    JSON.stringify({ repositories: [], protectedPaths: [], orbStack: false }),
  );
  for (const report of [f.scan(), scheduled(f)]) {
    assert.deepEqual(report.entries, []);
    assert.deepEqual(report.issues, []);
    assert.ok(report.disk.capacityBytes > 0);
  }
  assert.equal(existsSync(join(f.env.HOME, "invoked")), false);
});
