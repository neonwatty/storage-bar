import assert from "node:assert/strict";
import { mkdirSync, renameSync, utimesSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { loadConfig } from "../dist/maintenance/config.js";
import { dayMs } from "../dist/maintenance/model.js";
import { command } from "../dist/maintenance/system.js";
import { inventoryWorktrees } from "../dist/maintenance/worktree-plan.js";
import { fixture } from "./cache-fixture.mjs";

function linked(t) {
  const f = fixture(t, "worktrees");
  const config = loadConfig(f.configPath, "batches");
  assert.equal(config.worktreeDays, 7);
  const observed = Math.floor(Date.now() / 1000) * 1000;
  const threshold = observed - 7 * dayMs;
  const inspect = (now = observed, activity = []) => {
    const result = inventoryWorktrees(
      config,
      command,
      now,
      new Set(),
      activity,
    );
    assert.deepEqual(result.issues, []);
    return result.entries.find((row) => row.target === f.path);
  };
  const age = (...files) => {
    for (const file of files)
      utimesSync(file, new Date(threshold), new Date(threshold));
  };
  return { ...f, config, observed, threshold, inspect, age };
}

test("a seven-day checkout follows the latest Git, source, build and chat evidence to the millisecond", (t) => {
  const { path, target, git, observed, threshold, inspect, age } = linked(t);
  const metadata = git("-C", path, "rev-parse", "--absolute-git-dir").trim();
  const chat = {
    path,
    automated: true,
    protected: false,
    lastActivity: threshold - 1000,
  };
  for (const source of [
    join(metadata, "logs/HEAD"),
    join(metadata, "gitdir"),
    join(metadata, "commondir"),
    metadata,
    join(path, ".git"),
    join(path, "app.js"),
    join(target, "cache/build.js"),
    null,
  ]) {
    if (source) age(source);
    else chat.lastActivity = threshold;
    for (const tick of [-1, 0, 1]) {
      const row = inspect(observed + tick, [chat]);
      assert.equal(row.decision, tick < 0 ? "hold" : "candidate");
      assert.equal(row.lastActivityAt, new Date(threshold).toISOString());
    }
    const earlier = new Date(threshold - 1000);
    if (source) utimesSync(source, earlier, earlier);
  }
  for (const lastActivity of [null, observed + 1]) {
    assert.equal(
      inspect(observed, [{ ...chat, lastActivity }]).decision,
      "hold",
    );
  }
  assert.equal(inspect(observed, null).decision, "hold");
});

test("a clean checkout with no outputs can qualify at seven days without relaxing cache rules", (t) => {
  const { env, path, target, observed, threshold, inspect, age } = linked(t);
  age(path);
  assert.match(inspect().reasons.join(" "), /fewer than 14 days/);
  renameSync(target, join(env.HOME, "parked"));
  age(path);
  for (const tick of [-1, 0, 1]) {
    const row = inspect(observed + tick);
    assert.equal(row.decision, tick < 0 ? "hold" : "candidate");
    assert.equal(row.lastActivityAt, new Date(threshold).toISOString());
  }
});

test("a matching published branch cannot override a protected or tool-managed checkout", (t) => {
  const { config, path, inspect } = linked(t);
  assert.equal(inspect().decision, "candidate");
  config.codexWorktreeRoots.push(path);
  assert.match(inspect().reasons.join(" "), /managed by Codex/);
  config.codexWorktreeRoots.pop();
  config.protectedPaths.push(path);
  assert.match(inspect().reasons.join(" "), /Protected path/);
});

test("unsafe nested projects and unproven dependencies veto the whole checkout", (t) => {
  const { config, git, env, path, target, inspect, age, observed, threshold } =
    linked(t);
  const nested = join(target, "child");
  mkdirSync(nested);
  git("-C", nested, "init");
  age(nested, target);
  const chat = [
    { path, automated: true, protected: false, lastActivity: threshold },
  ];
  assert.match(inspect(observed, chat).reasons.join(" "), /nested Git/);
  renameSync(nested, join(env.HOME, "nested"));
  const install = join(path, "node_modules");
  mkdirSync(install);
  writeFileSync(join(install, "unknown"), "local data");
  age(path, target, install, join(install, "unknown"));
  assert.match(inspect(observed, chat).reasons.join(" "), /standalone npm/);
  config.protectedPaths.push(install);
  assert.equal(inspect(observed, chat).decision, "hold");
});

test("fresh or missing registration evidence holds the checkout independently of its cache", (t) => {
  const { git, env, path, target, observed, inspect, scan } = linked(t);
  const metadata = git("-C", path, "rev-parse", "--absolute-git-dir").trim();
  const future = new Date(observed + 60_000);
  utimesSync(join(metadata, "gitdir"), future, future);
  const row = inspect();
  assert.equal(row.lastActivityAt, future.toISOString());
  assert.equal(row.decision, "hold");
  assert.equal(
    scan().entries.find((e) => e.target === target).decision,
    "candidate",
  );
  renameSync(join(metadata, "index"), join(env.HOME, "saved-index"));
  const missing = inspect();
  assert.equal(missing.decision, "hold");
  assert.match(missing.reasons.join(" "), /registration evidence incomplete/);
  assert.ok(!missing.worktreeIdentity);
});
