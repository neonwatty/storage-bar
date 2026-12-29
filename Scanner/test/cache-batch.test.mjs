import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import {
  existsSync,
  mkdirSync,
  readFileSync,
  renameSync,
  statSync,
  symlinkSync,
  utimesSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";
import process from "node:process";
import { test } from "node:test";
import { DatabaseSync } from "node:sqlite";
import { URL } from "node:url";
import { fixture, generatedFile } from "./cache-fixture.mjs";

// Load the scanner only in a fresh process with a synthetic HOME and commands.
// The program comes from the test body. All paths and JSON travel on stdin.
function exercise(f, check) {
  const module = new URL("../dist/maintenance/cleanup.js", import.meta.url);
  const program = `
    import assert from "node:assert/strict";
    import fs from "node:fs";
    import { mock } from "node:test";
    import { syncBuiltinESMExports } from "node:module";
    import { prepareCacheBatch } from ${JSON.stringify(module.href)};
    const { plan, targets, configPath } = JSON.parse(fs.readFileSync(0, "utf8"));
    const prepare = (selection = targets, input = plan) => prepareCacheBatch(input, selection, configPath);
    (${check})({assert, fs, mock, syncBuiltinESMExports, plan, targets, prepare});
  `;
  execFileSync(process.execPath, ["--input-type=module", "--eval", program], {
    env: f.env,
    input: JSON.stringify({
      plan: JSON.parse(readFileSync(f.file, "utf8")),
      targets: f.targets,
      configPath: f.configPath,
    }),
    timeout: 30_000,
    stdio: ["pipe", "pipe", "pipe"],
  });
}

test("reject malformed and ambiguous selections without touching either checkout", (t) => {
  const f = fixture(t, "separate");
  exercise(f, ({ assert, prepare, plan, targets }) => {
    const [first, second] = targets;
    for (const ids of [
      [],
      [first, first],
      [first + "/other"],
      [second, first],
    ]) {
      assert.throws(() => prepare(ids));
    }
    const row = plan.entries.find((r) => r.target === first);
    for (const patch of [
      { entries: [...plan.entries, row] },
      { observedAt: new Date(0).toISOString() },
      { observedAt: new Date(Date.now() + 60_000).toISOString() },
      { issues: ["Incomplete"] },
      { reviewPolicy: undefined },
      { activity: { available: false } },
      { disk: null },
      { dockerHistory: { ...plan.dockerHistory, objects: undefined } },
      {
        dockerHistory: {
          ...plan.dockerHistory,
          observedAt: new Date(0).toISOString(),
        },
      },
    ]) {
      assert.throws(() => prepare([first], { ...plan, ...patch }));
    }
    const batch = prepare();
    assert.throws(() => batch.next(second));
  });
  assert.ok(f.targets.every((p) => existsSync(join(p, "generated"))));
});

test("the ordered batch is immutable and each approval is consumed once", (t) => {
  const f = fixture(t, "separate");
  exercise(f, ({ assert, prepare, plan, targets }) => {
    const [first, second] = targets;
    const batch = prepare();
    plan.entries.length = 0;
    targets.reverse();
    assert.equal(batch.next(first).status, "removed");
    assert.throws(() => batch.next(first));
    assert.equal(batch.next(second).status, "removed");
    assert.throws(() => batch.next(second));
  });
  assert.ok(f.targets.every((p) => !existsSync(p)));
  assert.equal(f.scan().entries.filter((row) => row.approval).length, 0);
  assert.equal(readFileSync(join(f.path, "app.js"), "utf8"), "tracked");
});

test("a missing cache is recognized without claiming a removal", (t) => {
  const f = fixture(t);
  const original = join(f.env.HOME, "saved");
  renameSync(f.target, original);
  exercise(f, ({ assert, prepare, targets }) => {
    assert.equal(prepare().next(targets[0]).status, "alreadyRemoved");
  });
  assert.ok(existsSync(join(original, "example/generated")));
});

test("false success leaves an unverified outcome and stops the next attempt", (t) => {
  const f = fixture(t, "separate");
  exercise(
    f,
    ({ assert, prepare, targets, mock, fs, syncBuiltinESMExports }) => {
      const batch = prepare();
      mock.method(fs, "rmdirSync", () => {});
      syncBuiltinESMExports();
      const result = batch.next(targets[0]);
      assert.equal(result.status, "unverified");
      assert.equal(batch.next(targets[1]).status, "held");
    },
  );
  assert.ok(existsSync(generatedFile(f.targets[1])));
});

function addBind(f) {
  const row = [
    "f".repeat(64),
    "/test",
    "running",
    "",
    {},
    [{ Type: "bind", Source: f.target }],
    "no",
    0,
    "sha256:" + "a".repeat(64),
  ];
  writeFileSync(
    join(f.env.HOME, "bind"),
    row.map((v) => JSON.stringify(v)).join("\t") + "\n",
  );
  const output = f.scan().entries.find((row) => row.target === f.target);
  assert.deepEqual(output.reasons, ["Docker bind mount overlaps checkout"]);
}

const changes = {
  "same-timestamp replacement"(f) {
    const old = statSync(f.target);
    renameSync(f.target, join(f.env.HOME, "saved"));
    mkdirSync(join(f.target, "example"), { recursive: true });
    writeFileSync(generatedFile(f.target), "disposable");
    utimesSync(f.target, old.atime, old.mtime);
  },
  "active process"(f) {
    writeFileSync(
      join(f.env.HOME, "lsof"),
      '#!/bin/sh\necho "n$HOME/fixture/app.js"\n',
    );
  },
  "newly tracked file"(f) {
    f.git("-C", f.path, "add", "-f", "--", generatedFile(f.target));
  },
  "linked target"(f) {
    const original = join(f.env.HOME, "saved");
    renameSync(f.target, original);
    symlinkSync(original, f.target);
  },
  "a new build"(f) {
    writeFileSync(join(f.target, "BUILD_ID"), "new build");
  },
  "a source edit"(f) {
    writeFileSync(join(f.path, "app.js"), "new source");
  },
  "a protected path"(f) {
    const policy = JSON.parse(readFileSync(f.configPath, "utf8"));
    writeFileSync(
      f.configPath,
      JSON.stringify({ ...policy, protectedPaths: [f.target] }),
    );
  },
  "recent chat activity"(f) {
    const db = (name) =>
      new DatabaseSync(join(f.env.HOME, ".codex", name + ".sqlite"));
    const history = db("thread_history_1");
    const state = db("state_5");
    try {
      const now = Date.now();
      const end = Math.floor(now / 1000);
      state
        .prepare("UPDATE threads SET cwd=?, updated_at_ms=? WHERE id='t'")
        .run(f.path, now);
      history
        .prepare("INSERT INTO thread_turns VALUES ('t','completed',?,?,1)")
        .run(end - 1, end);
    } finally {
      state.close();
      history.close();
    }
  },
  "a Docker bind mount": addBind,
};

for (const [name, change] of Object.entries(changes)) {
  test(`hold after review for ${name}`, (t) => {
    const f = fixture(t);
    change(f);
    exercise(f, ({ assert, prepare, targets }) => {
      const result = prepare().next(targets[0]);
      assert.equal(result.status, "held");
    });
    assert.equal(readFileSync(generatedFile(f.target), "utf8"), "disposable");
  });
}

test("a build that recreates the cache during removal survives and prevents a success receipt", (t) => {
  const f = fixture(t);
  exercise(
    f,
    ({ assert, prepare, targets, mock, fs, syncBuiltinESMExports }) => {
      const original = fs.renameSync;
      mock.method(
        fs,
        "renameSync",
        (from, to) => {
          original(from, to);
          fs.mkdirSync(targets[0]);
          fs.writeFileSync(targets[0] + "/new", "restarted build");
        },
        { times: 1 },
      );
      syncBuiltinESMExports();
      const batch = prepare();
      assert.equal(batch.next(targets[0]).status, "unverified");
      assert.throws(() => batch.next(targets[0]));
    },
  );
  assert.equal(readFileSync(join(f.target, "new"), "utf8"), "restarted build");
});

test("an interrupted move cannot look like success on retry or verification", (t) => {
  const f = fixture(t, "separate");
  const pending = join(f.path, ".storagebar-example");
  mkdirSync(pending);
  renameSync(f.target, join(pending, "pending"));
  exercise(f, ({ assert, prepare, targets }) => {
    const retry = prepare();
    assert.equal(retry.next(targets[0]).status, "unverified");
    assert.equal(retry.next(targets[1]).status, "held");
  });
  const check = spawnSync(
    process.execPath,
    [
      f.args[0],
      "verify",
      "--report",
      f.file,
      "--bucket",
      "cache",
      "--target",
      f.target,
    ],
    { env: f.env, encoding: "utf8" },
  );
  assert.equal(check.status, 2, check.stderr);
  assert.equal(JSON.parse(check.stdout).results[0].status, "unverified");
  assert.ok(existsSync(join(pending, "pending", "generated")));
  assert.ok(existsSync(generatedFile(f.targets[1])));
});

test("removing the first sibling invalidates the checkout observation for the second", (t) => {
  const f = fixture(t, true);
  exercise(f, ({ assert, prepare, targets }) => {
    const batch = prepare();
    assert.equal(batch.next(targets[0]).status, "removed");
    assert.equal(batch.next(targets[1]).status, "held");
  });
  assert.ok(!existsSync(f.targets[0]));
  assert.ok(existsSync(generatedFile(f.targets[1])));
});
