import process from "node:process";
import assert from "node:assert/strict";
import {
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
  mkdirSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { DatabaseSync } from "node:sqlite";
import { classifyThread, codexActivity } from "../dist/maintenance/codex.js";
import { history } from "../dist/maintenance/history.js";
import { daily } from "../dist/maintenance/daily.js";
import { dayMs } from "../dist/maintenance/model.js";
import { manifest, applyPlan } from "../dist/maintenance/cleanup.js";

const now = Date.parse("2026-12-20T16:30:00Z");
const old = now - 14 * dayMs;
const row = {
  updated: old,
  recent: old,
  source: "exec",
  has_user_event: 0,
  is_pinned: 0,
};
const ended = {
  status: "failed",
  started_at: old / 1000 - 10,
  completed_at: old / 1000,
};

test("only known, terminal automated runs get the shorter window", () => {
  for (const status of ["completed", "failed"]) {
    const info = classifyThread(row, [{ ...ended, status }], now);
    assert.deepEqual(info, {
      protected: false,
      automated: true,
      lastActivity: old,
    });
  }
  for (const turns of [
    [],
    [{ ...ended, status: "inProgress" }],
    [{ ...ended, completed_at: null }],
    [ended, { ...ended, started_at: now / 1000 }],
  ]) {
    assert.equal(classifyThread(row, turns, now).protected, true);
  }
  for (const change of [
    { source: "unknown" },
    { is_pinned: 1 },
    { updated: now + 1 },
  ]) {
    assert.ok(classifyThread({ ...row, ...change }, [ended], now).protected);
  }
  assert.equal(
    classifyThread({ ...row, has_user_event: 1 }, [ended], now).automated,
    false,
  );
});

function temp(t) {
  const path = mkdtempSync(join(tmpdir(), "scanner-test-"));
  t.after(() => rmSync(path, { recursive: true, force: true }));
  return path;
}
function db(root, name, sql) {
  const con = new DatabaseSync(join(root, name + ".sqlite"));
  con.exec(sql);
  con.close();
}

test("local activity joins pins, queued work, goals and automation references", (t) => {
  const root = temp(t);
  const cfg = { repositories: [{ worktreeRoots: ["/fixture"] }] };
  const query = () => codexActivity(cfg, root, now);
  assert.equal(query(), null);
  mkdirSync(join(root, "automations", "test"), { recursive: true });
  writeFileSync(
    join(root, "automations", "test", "automation.toml"),
    'status = "ACTIVE"\ntarget_thread_id = "scheduled-chat"',
  );
  writeFileSync(
    join(root, ".codex-global-state.json"),
    JSON.stringify({ "pinned-thread-ids": ["pinned"] }),
  );
  const ids = ["pinned", "queued", "goal", "scheduled-chat", "finished"];
  db(
    root,
    "state_5",
    `CREATE TABLE threads(id,cwd,source,is_pinned,has_user_event,updated_at_ms,updated_at,recency_at_ms,recency_at);
 ${ids.map((id) => "INSERT INTO threads VALUES ('" + id + "','/fixture/" + id + "','exec',0,0," + old + ",0,0,0);").join("")}`,
  );
  db(
    root,
    "thread_history_1",
    `CREATE TABLE thread_turns(thread_id,status,started_at,completed_at,rollout_ordinal);
 ${ids.map((id) => "INSERT INTO thread_turns VALUES ('" + id + "','failed',1,2,1);").join("")}`,
  );
  db(
    root,
    "queue_1",
    "CREATE TABLE queued_items(thread_id); INSERT INTO queued_items VALUES ('queued')",
  );
  db(
    root,
    "goals_1",
    "CREATE TABLE thread_goals(thread_id,status); INSERT INTO thread_goals VALUES ('goal','active')",
  );
  assert.deepEqual(
    query().map((x) => x.protected),
    [true, true, true, true, false],
  );
});

test("image review needs 30 days of observations, resets on gaps and any container reference", () => {
  const image = "sha256:" + "c".repeat(64);
  const sample = (days, prior, containers = []) =>
    history(now + days * dayMs, containers, [image], "fixture-engine", prior);
  const data = [sample(0)];
  for (let i = 1; i <= 29; i++) data.unshift(sample(i, data));
  assert.equal(data[0].objects[0].review, false);
  assert.equal(sample(30, data).objects[0].review, true);
  assert.equal(sample(31, data).objects[0].review, false);
  const withRef = sample(30, data, [
    { id: "a", image, status: "exited", stoppedAt: old },
  ]);
  assert.equal(withRef.objects[0].state, "exited");
  assert.equal(withRef.objects[1].review, false);
  assert.equal(sample(31, [withRef, ...data]).objects[0].review, false);
});

test("daily writes one private report per Phoenix date, never calls a mutating command", (t) => {
  const dir = temp(t);
  const priorLockDirectory = process.env.STORAGEBAR_SCAN_LOCK_DIRECTORY;
  process.env.STORAGEBAR_SCAN_LOCK_DIRECTORY = join(dir, "locks");
  t.after(() => {
    if (priorLockDirectory === undefined)
      delete process.env.STORAGEBAR_SCAN_LOCK_DIRECTORY;
    else process.env.STORAGEBAR_SCAN_LOCK_DIRECTORY = priorLockDirectory;
  });
  const file = join(dir, "config.json");
  writeFileSync(
    file,
    JSON.stringify({ diskPath: dir, repositories: [], orbStack: true }),
  );
  const run = (program, args) => {
    assert.equal(program, "docker");
    const output = {
      "context inspect": JSON.stringify("unix:///tmp/fake"),
      "info --format": "fixture-engine",
      "container ls": "",
      "image ls": "sha256:" + "d".repeat(64),
      "system df": JSON.stringify({
        Type: "Images",
        Size: "1GB",
        Reclaimable: "0B",
      }),
    }[args.slice(2, 4).join(" ")];
    assert.notEqual(output, undefined);
    return { status: 0, output };
  };
  assert.equal(
    daily(dir, file, now, run, () => now),
    0,
  );
  assert.equal(
    daily(
      dir,
      file,
      now,
      () => assert.fail(),
      () => now,
    ),
    0,
  );
  assert.equal(
    daily(dir, file, now + dayMs, run, () => now + dayMs),
    0,
  );
  const saved = JSON.parse(readFileSync(join(dir, "2026-12-21.json")));
  assert.equal(saved.mode, "plan");
  assert.equal(
    saved.dockerHistory.objects[0].since,
    new Date(now).toISOString(),
  );
});

test("explicit approval covers only original unchanged generated outputs", async () => {
  const item = {
    resource: "generated-output",
    target: "/example/node_modules",
    action: "remove",
    decision: "candidate",
    approval: { root: "/example", head: "v1" },
  };
  const a = { ...item, target: "/example/.next" };
  const input = {
    mode: "plan",
    schemaVersion: 2,
    observedAt: new Date().toISOString(),
    entries: [
      item,
      a,
      { ...item, resource: "worktree" },
      { ...item, resource: "container" },
    ],
    issues: [],
  };
  const removed = [];
  const ops = {
    confirm: async () => false,
    rescan: () => [
      item,
      { ...a, approval: { ...a.approval, head: "v2" } },
      { ...item, target: "/example/new/node_modules" },
    ],
    remove: (r) => removed.push(r.target),
  };
  await assert.rejects(applyPlan(input, ops), /declined/);
  assert.deepEqual(removed, []);
  for (const edits of [
    { observedAt: new Date(old).toISOString() },
    { issues: ["no activity"] },
    { entries: [item, item] },
    { entries: [{ ...item, target: "/example/../node_modules" }] },
  ]) {
    assert.throws(() => manifest({ ...input, ...edits }, Date.now()));
  }
  ops.confirm = async (rows) => rows.length === 2;
  const results = await applyPlan(input, ops);
  assert.deepEqual(
    results.map((x) => x.status),
    ["removed", "held"],
  );
  assert.deepEqual(removed, [item.target]);
});

test("a partial failure keeps the completed cleanup receipt", async () => {
  const row = {
    target: "/example/node_modules",
    resource: "generated-output",
    decision: "candidate",
    action: "remove",
    approval: { root: "/example" },
  };
  const entries = [row, { ...row, target: "/example/.next" }];
  const results = await applyPlan(
    {
      mode: "plan",
      schemaVersion: 2,
      observedAt: new Date().toISOString(),
      entries,
      issues: [],
    },
    {
      confirm: async () => true,
      rescan: () => entries,
      remove: (r) => {
        if (r !== row) throw new Error("fixture");
        return true;
      },
    },
  );
  assert.deepEqual(
    results.map((r) => r.status),
    ["removed", "error"],
  );
});
