import assert from "node:assert/strict";
import {
  existsSync,
  linkSync,
  mkdirSync,
  mkdtempSync,
  realpathSync,
  rmSync,
  utimesSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { execFileSync } from "node:child_process";
import { test } from "node:test";
import { inventoryWorktrees } from "../dist/maintenance/worktree-plan.js";
import { readActivity } from "../dist/maintenance/activity.js";
import { loadConfig } from "../dist/maintenance/config.js";
import { dayMs } from "../dist/maintenance/model.js";
import { npmInputs } from "./cache-fixture.mjs";
import { command } from "../dist/maintenance/system.js";

const now = Date.parse("2026-12-04T12:00:00Z");

function git(cwd, ...args) {
  return execFileSync("git", ["-C", cwd, ...args], {
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
  }).trim();
}

function ageTree(path, time) {
  const gd = git(path, "rev-parse", "--absolute-git-dir");
  const candidates = [
    path,
    join(path, ".gitignore"),
    join(path, "app.js"),
    join(path, "package.json"),
    join(path, "package-lock.json"),
    join(path, "node_modules/.package-lock.json"),
    join(path, "node_modules/example"),
    join(path, "node_modules/example/package.json"),
    join(path, "node_modules"),
    join(path, "node_modules/package.js"),
    join(path, ".env"),
    join(gd, "HEAD"),
    join(gd, "index"),
    join(gd, "logs/HEAD"),
  ];
  for (const target of candidates) {
    if (existsSync(target)) utimesSync(target, new Date(time), new Date(time));
  }
}

function setup(t) {
  const base = realpathSync(mkdtempSync(join(tmpdir(), "storage-plan-git-")));
  t.after(() => rmSync(base, { recursive: true, force: true }));
  const project = join(base, "primary");
  mkdirSync(project);
  git(project, "init");
  git(project, "config", "user.name", "Fixture");
  git(project, "config", "user.email", "fixture@example.test");
  writeFileSync(join(project, ".gitignore"), "node_modules/\n.next/\n.env\n");
  writeFileSync(join(project, "app.js"), "fixture");
  npmInputs(project);
  git(project, "add", ".");
  git(project, "commit", "-m", "fixture");
  const publishedRef = "refs/remotes/origin/main";
  git(project, "update-ref", publishedRef, "HEAD");
  const config = {
    repositories: [{ path: project, worktreeRoots: [base], publishedRef }],
    protectedPaths: [],
    codexWorktreeRoots: [],
    activityFile: null,
    generatedDays: 7,
    worktreeDays: 30,
  };
  function add(name, days, source = "HEAD") {
    const checkout = join(base, name);
    git(project, "worktree", "add", "--detach", checkout, source);
    mkdirSync(join(checkout, "node_modules"));
    npmInputs(checkout, true);
    writeFileSync(join(checkout, "node_modules/package.js"), "rebuildable");
    ageTree(checkout, now - days * dayMs);
    return checkout;
  }
  function inspect(path, activity = [], opened = new Set()) {
    return inventoryWorktrees(
      config,
      command,
      now,
      opened,
      activity,
    ).entries.filter(
      (entry) =>
        entry.target === path || entry.target === join(path, "node_modules"),
    );
  }
  return { base, project, add, inspect, config };
}

test("registered worktrees can qualify at 30 days and keep primary checkouts", (t) => {
  const f = setup(t);
  const path = f.add("old tree with spaces", 30);
  const [whole, cache] = f.inspect(path);
  assert.equal(whole.decision, "candidate");
  assert.equal(cache.decision, "candidate");
  assert.ok(cache.estimatedBytes > 0);
  assert.equal(f.inspect(f.project)[0].reasons[0], "Primary worktree");
  assert.equal(existsSync(join(path, "node_modules/package.js")), true);

  const mid = f.add("between-limits", 14);
  const [middle, generated] = f.inspect(mid);
  assert.equal(middle.decision, "hold");
  assert.equal(generated.decision, "candidate");
});

test("a seven-day whole-worktree override keeps the generated-output safety checks", (t) => {
  const f = setup(t);
  const file = join(f.base, "config.json");
  const repositories = f.config.repositories;
  writeFileSync(file, JSON.stringify({ repositories }));
  assert.equal(loadConfig(file).worktreeDays, 30);
  writeFileSync(file, JSON.stringify({ repositories, worktreeDays: 6 }));
  assert.throws(() => loadConfig(file), /thresholds must be ordered/);
  writeFileSync(file, JSON.stringify({ repositories, worktreeDays: 7 }));
  f.config.worktreeDays = loadConfig(file).worktreeDays;

  const path = f.add("seven-days-idle", 7);
  const automated = {
    automated: true,
    lastActivity: now - 7 * dayMs,
    path,
    protected: false,
  };
  assert.equal(f.inspect(path, [automated])[0].decision, "candidate");
  assert.match(f.inspect(path)[0].reasons.join(" "), /fewer than 14 days/);

  const recent = { ...automated, lastActivity: now - 7 * dayMs + 1 };
  assert.match(
    f.inspect(path, [recent])[0].reasons.join(" "),
    /fewer than 7 days/,
  );

  rmSync(join(path, "node_modules"), { recursive: true });
  ageTree(path, now - 7 * dayMs);
  assert.equal(f.inspect(path)[0].decision, "candidate");

  const nested = join(path, "nested");
  mkdirSync(nested);
  git(nested, "init");
  utimesSync(nested, new Date(now - 7 * dayMs), new Date(now - 7 * dayMs));
  ageTree(path, now - 7 * dayMs);
  assert.match(f.inspect(path)[0].reasons.join(" "), /nested Git checkout/);
});

test("local files and unpublished commits hold the whole checkout", (t) => {
  const f = setup(t);
  const dirty = f.add("private-settings", 20);
  writeFileSync(join(dirty, ".env"), "synthetic");
  ageTree(dirty, now - 20 * dayMs);
  const [held, generated] = f.inspect(dirty);
  assert.match(held.reasons.join(" "), /Local changes/);
  assert.equal(generated.decision, "candidate");

  const unpublished = f.add("unpublished", 20);
  git(unpublished, "commit", "--allow-empty", "-m", "local commit");
  ageTree(unpublished, now - 20 * dayMs);
  assert.match(
    f.inspect(unpublished)[0].reasons.join(" "),
    /remote-tracking ref/,
  );

  const modified = f.add("dirty", 20);
  writeFileSync(join(modified, "app.js"), "uncommitted change");
  ageTree(modified, now - 20 * dayMs);
  assert.match(f.inspect(modified)[0].reasons.join(" "), /Local changes/);
});

test("pinned chats, active processes, unknown liveness and nested checkouts hold", (t) => {
  const f = setup(t);
  const path = f.add("outer", 20);
  assert.equal(
    f.inspect(path, null, new Set([join(path, "app.js")]))[0].decision,
    "hold",
  );
  assert.match(
    f.inspect(path, null, null)[0].reasons.join(" "),
    /process inventory/,
  );
  const snapshot = join(f.base, "chat-activity.json");
  writeFileSync(
    snapshot,
    JSON.stringify({
      observedAt: new Date(now).toISOString(),
      worktrees: [{ path, active: false, pinned: true, lastActivityAt: null }],
    }),
  );
  const recent = f.inspect(path, readActivity(snapshot, now));
  assert.equal(recent.length, 2);
  assert.ok(recent.every((row) => row.decision === "hold"));
  assert.match(recent[0].reasons.join(" "), /pinned chat/);
  assert.equal(readActivity(snapshot, now + dayMs), null);

  f.config.codexWorktreeRoots.push(path);
  assert.match(
    f.inspect(path, null)[1].reasons.join(" "),
    /snapshot unavailable/,
  );
  f.config.codexWorktreeRoots = [];

  f.add("outer/nested", 20);
  ageTree(path, now - 20 * dayMs);
  assert.match(f.inspect(path)[0].reasons.join(" "), /nested (Git )?checkout/);
});

test("a standalone repository inside ignored output holds both removal candidates", (t) => {
  const f = setup(t);
  const path = f.add("private-checkout-cache", 20);
  const nested = join(path, "node_modules", "local-checkout");
  mkdirSync(nested);
  git(nested, "init");
  writeFileSync(join(nested, "private.txt"), "synthetic");
  ageTree(path, now - 20 * dayMs);

  const [whole, cache] = f.inspect(path);
  for (const item of [whole, cache]) {
    assert.equal(item.decision, "hold");
    assert.match(item.reasons.join(" "), /nested Git checkout/);
  }
  assert.ok(existsSync(join(nested, "private.txt")));
});

test("automated output qualifies at seven days, mixed activity waits fourteen, edits block both", (t) => {
  const f = setup(t);
  const path = f.add("automated", 7);
  const automated = {
    automated: true,
    lastActivity: now - 7 * dayMs,
    path,
    protected: false,
  };
  const human = { ...automated, automated: false };
  assert.equal(f.inspect(path, [automated, human])[1].decision, "hold");
  const row = f.inspect(path, [automated])[1];
  assert.equal(row.decision, "candidate");
  assert.equal(row.approval.root, path);
  assert.equal(
    f.inspect(path, [automated])[1].approval.fingerprint,
    row.approval.fingerprint,
  );
  writeFileSync(join(path, "app.js"), "new work");
  ageTree(path, now - 20 * dayMs);
  assert.equal(f.inspect(path, [automated])[1].decision, "hold");
});

test("cache eligibility uses the latest activity across both exact idle boundaries", (t) => {
  const f = setup(t);
  for (const days of [7, 14]) {
    const path = f.add("cache-" + days, 21);
    const boundary = now - days * dayMs;
    const row = { path, automated: days === 7, protected: false };
    const inspect = (lastActivity) =>
      f
        .inspect(path, [{ ...row, lastActivity }])
        .find((e) => e.target === join(path, "node_modules"));
    for (const offset of [1, 0, -1]) {
      const time = boundary + offset;
      const cache = inspect(time);
      assert.equal(cache.decision, offset > 0 ? "hold" : "candidate");
      assert.equal(cache.lastActivityAt, new Date(time).toISOString());
    }
    assert.equal(inspect(null).decision, "hold");
    for (const name of ["app.js", "node_modules/package.js"]) {
      const file = join(path, name);
      const recent = new Date(boundary + 1000);
      utimesSync(file, recent, recent);
      assert.equal(inspect(boundary).decision, "hold");
      ageTree(path, now - 21 * dayMs);
      assert.equal(inspect(boundary).decision, "candidate");
    }
  }
});

test("duplicate links within one cache hold before any file can be removed", (t) => {
  const f = setup(t);
  const path = f.add("linked", 20);
  const folder = join(path, "node_modules");
  const source = join(folder, "package.js");
  linkSync(source, join(f.base, "store"));
  assert.equal(f.inspect(path)[1].decision, "candidate");
  const second = join(folder, "other.js");
  linkSync(source, second);
  ageTree(path, now - 20 * dayMs);
  const [, cache] = f.inspect(path);
  assert.equal(cache.decision, "hold");
  assert.match(cache.reasons.join(" "), /Multiple links/);
  assert.ok(existsSync(source) && existsSync(second));
});
