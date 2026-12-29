import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import {
  existsSync,
  readFileSync,
  readdirSync,
  lutimesSync,
  writeFileSync,
} from "node:fs";
import { dirname, join } from "node:path";
import process from "node:process";
import { test } from "node:test";
import { URL } from "node:url";
import { dayMs } from "../dist/maintenance/model.js";
import { missing } from "./npm-invalid.mjs";
import { fixture } from "./cache-fixture.mjs";

function age(f) {
  const git = f.git("-C", f.path, "rev-parse", "--absolute-git-dir").trim();
  const old = new Date(Date.now() - 40 * dayMs);
  for (const name of readdirSync(f.path, { recursive: true })) {
    if (name !== ".git") lutimesSync(join(f.path, name), old, old);
  }
  for (const path of [
    f.path,
    join(git, "index"),
    join(git, "HEAD"),
    join(git, "logs/HEAD"),
  ])
    lutimesSync(path, old, old);
}

function commit(f) {
  const git = (...args) => f.git("-C", f.path, ...args);
  git("add", "-A");
  git("commit", "--allow-empty", "-m", "fixture inputs");
  git("update-ref", "refs/remotes/origin/main", "HEAD");
  const config = JSON.parse(readFileSync(f.configPath, "utf8"));
  config.repositories[0].publishedRef = "refs/remotes/origin/main";
  writeFileSync(f.configPath, JSON.stringify(config));
  age(f);
}

function attempt(f, plan, duringStaging = false) {
  const module = new URL("../dist/maintenance/cleanup.js", import.meta.url);
  const code = `
    import { prepareCacheBatch } from ${JSON.stringify(module.href)};
    import { readFileSync, writeFileSync } from "node:fs";
    import { mock } from "node:test";
    const { target, config, plan, duringStaging } = JSON.parse(readFileSync(0, "utf8"));
    const batch = prepareCacheBatch(plan, [target], config);
    if (duringStaging) {
      const enter = process.chdir;
      mock.method(process, "chdir", dir => {
        enter(dir);
        writeFileSync("package-lock.json", "{}");
      }, {times:1});
    }
    process.stdout.write(batch.next(target).status);
  `;
  return execFileSync(
    process.execPath,
    ["--input-type=module", "--eval", code],
    {
      env: f.env,
      encoding: "utf8",
      input: JSON.stringify({
        plan,
        target: f.target,
        config: f.configPath,
        duringStaging,
      }),
      timeout: 30_000,
      stdio: ["pipe", "pipe", "pipe"],
    },
  );
}

function assertHeld(f) {
  const report = f.scan();
  assert.deepEqual(report.issues, []);
  const rows = report.entries.filter(
    (e) => e.target === f.target || e.target === f.path,
  );
  assert.equal(rows.length, 2);
  for (const row of rows) {
    assert.equal(row.decision, "hold");
    assert.match(row.reasons.join(" "), /standalone npm/);
    assert.ok(!row.approval && !row.worktreeIdentity);
  }
  const next = report.entries.find((e) => e.target === join(f.path, ".next"));
  assert.equal(next.decision, "candidate");
}

for (const [reason, change] of Object.entries(missing)) {
  test(reason + " holds dependencies and their worktree only", (t) => {
    const f = fixture(t, true);
    change(f);
    commit(f);
    assertHeld(f);
  });
}

test("assume-unchanged cannot hide an edited rebuild input", (t) => {
  const f = fixture(t, true);
  commit(f);
  const original = f.scan();
  assert.equal(
    original.entries.find((e) => e.target === f.path).decision,
    "candidate",
  );
  const lock = join(f.path, "package-lock.json");
  f.git(
    "-C",
    f.path,
    "update-index",
    "--assume-unchanged",
    "--",
    "package-lock.json",
  );
  writeFileSync(lock, readFileSync(lock, "utf8") + " ");
  age(f);
  assertHeld(f);
  assert.equal(attempt(f, original), "held");
  assert.ok(existsSync(join(f.target, "example/generated")));
});

test("committed dependencies cannot be removed indirectly with the checkout", (t) => {
  const f = fixture(t, true);
  f.git("-C", f.path, "add", "-f", "--", "node_modules");
  commit(f);
  const report = f.scan();
  const whole = report.entries.find((e) => e.target === f.path);
  assert.equal(whole.decision, "hold");
  assert.match(whole.reasons.join(" "), /Tracked or unknown dependency/);
  assert.ok(!report.entries.some((e) => e.target === f.target && e.approval));
});

test("the final staging guard sees a late change to the tracked lockfile", (t) => {
  const f = fixture(t, true);
  assert.equal(attempt(f, f.scan(), true), "held");
  assert.equal(readFileSync(join(f.path, "package-lock.json"), "utf8"), "{}");
  assert.equal(
    readFileSync(join(f.target, "example/generated"), "utf8"),
    "disposable",
  );
  assert.ok(
    !readdirSync(f.path).some((name) => name.startsWith(".storagebar-")),
  );
});

function offlineProject(f) {
  const env = {
    ...f.env,
    PATH: dirname(process.execPath) + ":" + f.env.PATH,
    npm_config_cache: join(f.env.HOME, "npm-cache"),
  };
  const options = {
    cwd: f.path,
    env,
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
    timeout: 30_000,
  };
  const npm = (...args) =>
    execFileSync(
      "npm",
      [...args, "--offline", "--ignore-scripts", "--no-audit", "--no-fund"],
      options,
    );
  const testModule = () =>
    execFileSync(
      process.execPath,
      [
        "-e",
        "require('node:assert/strict').equal(require('example/cache/build.js'),42)",
      ],
      options,
    );
  testModule();
  return () => {
    npm("ci");
    testModule();
  };
}

test("one selected npm install can be rebuilt and tested offline", (t) => {
  const f = fixture(t, true);
  const reinstall = offlineProject(f);
  const saved = [
    "app.js",
    "package.json",
    "package-lock.json",
    "example-1.0.0.tgz",
    ".next/generated",
  ];
  const snapshot = () => saved.map((name) => readFileSync(join(f.path, name)));
  const before = snapshot();
  const plan = f.scan();
  assert.equal(
    plan.entries.find((e) => e.target === f.target).decision,
    "candidate",
  );
  assert.equal(attempt(f, plan), "removed");
  assert.ok(!existsSync(f.target));
  assert.deepEqual(snapshot(), before);
  assert.ok(!f.scan().entries.some((e) => e.target === f.target));
  reinstall();
  assert.deepEqual(snapshot(), before);
});
