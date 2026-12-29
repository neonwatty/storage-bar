import assert from "node:assert/strict";
import { Buffer } from "node:buffer";
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { readFileSync, readdirSync, renameSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import process from "node:process";
import { test } from "node:test";
import { fileURLToPath, URL } from "node:url";
import { loadConfig } from "../dist/maintenance/config.js";
import { dayMs } from "../dist/maintenance/model.js";
import { fixture, generatedFile } from "./cache-fixture.mjs";
import { policyFixture } from "./policy-fixture.mjs";

function daily(f, path) {
  const dir = join(f.env.HOME, randomUUID());
  const file = fileURLToPath(new URL("../daily.mjs", import.meta.url));
  execFileSync(
    process.execPath,
    [file, "--config", path, "--report-dir", dir],
    {
      env: f.env,
      stdio: "pipe",
    },
  );
  const names = readdirSync(dir);
  assert.equal(names.length, 1);
  assert.match(names[0], /^\d{4}-\d{2}-\d{2}\.json$/);
  return JSON.parse(readFileSync(join(dir, names[0]), "utf8"));
}

function decisions(plan) {
  return plan.entries.map(({ target, decision }) => [target, decision]);
}

function scans(f, store, createCacheSession) {
  const policy = store.read();
  const manual = f.scan(store.path);
  assert.equal(manual.reviewPolicy.configFingerprint, policy.configFingerprint);
  const dated = daily(f, store.path);
  assert.ok(dated.monitoring.day);
  const worker = (mode) => {
    const dispatch = createCacheSession(
      store.path,
      undefined,
      mode,
      () => true,
    );
    const reply = dispatch({ operation: "scan", requestID: randomUUID() });
    const plan = JSON.parse(Buffer.from(reply.report, "base64").toString());
    const perform = () =>
      dispatch({
        operation: "perform",
        requestID: randomUUID(),
        token: reply.token,
        id: randomUUID(),
        index: 0,
        targets: [f.target],
      }).status;
    return { plan, perform };
  };
  const pilot = worker(true);
  const batch = worker("batches");
  for (const plan of [dated, pilot.plan, batch.plan]) {
    assert.deepEqual(plan.issues, []);
    assert.deepEqual(plan.reviewPolicy, manual.reviewPolicy);
    assert.deepEqual(plan.activity, manual.activity);
    assert.deepEqual(decisions(plan), decisions(manual));
  }
  const ready = manual.entries
    .filter((row) => row.approval)
    .map((row) => row.target);
  return { manual, pilot, batch, ready };
}

async function checkActivity(path, root, target) {
  const { inventoryWorktrees } =
    await import("../dist/maintenance/worktree-plan.js");
  const { command } = await import("../dist/maintenance/system.js");
  const config = loadConfig(path);
  const now = Date.now();
  const decide = (automated, elapsed) => {
    const observation = {
      path: root,
      lastActivity: now - elapsed,
      automated,
      protected: false,
    };
    const inventory = inventoryWorktrees(config, command, now, new Set(), [
      observation,
    ]);
    return inventory.entries.find((row) => row.target === target).decision;
  };
  for (const [automated, days] of [
    [true, 9],
    [false, 14],
    [undefined, 14],
  ]) {
    assert.equal(decide(automated, days * dayMs - 1), "hold");
    assert.equal(decide(automated, days * dayMs), "candidate");
    assert.equal(decide(automated, days * dayMs + 1), "candidate");
  }
}

// The command runner captures its environment on import. Set HOME on the
// native environment too, before resolving any policy or scanning inventory.
function isolate(t, env) {
  for (const [key, value] of Object.entries({
    ...env,
    STORAGEBAR_SCAN_REPORT_DIRECTORY: undefined,
  })) {
    const old = process.env[key];
    t.after(() => {
      if (old === undefined) delete process.env[key];
      else process.env[key] = old;
    });
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
  assert.equal(homedir(), env.HOME);
}

// Simulate an absent fixture cache without removing it. Only a recheck
// that agrees on policy, engine and checkout can confirm absence.
function confirmAbsent(f, review, prepareCacheBatch, path) {
  const legacy = prepareCacheBatch(review.manual, [f.target], path);
  const moved = join(f.env.HOME, "saved-output");
  renameSync(f.target, moved);
  try {
    assert.equal(legacy.next(f.target).status, "alreadyRemoved");
    assert.equal(review.batch.perform(), "alreadyRemoved");
  } finally {
    renameSync(moved, f.target);
  }
}

test("manual, dated, worker and legacy recheck share the saved policy through restore", async (t) => {
  const f = fixture(t, "separate");
  const original = readFileSync(f.configPath, "utf8");
  isolate(t, f.env);
  const store = policyFixture(t, JSON.parse(original), "batches");
  f.env.STORAGEBAR_SCAN_LOCK_DIRECTORY = store.lockDirectory;
  process.env.STORAGEBAR_SCAN_LOCK_DIRECTORY = store.lockDirectory;
  const { createCacheSession } =
    await import("../dist/maintenance/cache-session.js");
  const { prepareCacheBatch } = await import("../dist/maintenance/cleanup.js");
  const scan = () => scans(f, store, createCacheSession);
  const initial = store.read();
  const reviewed = scan();
  assert.deepEqual(reviewed.ready, f.targets);
  assert.match(reviewed.manual.activity.interpretation, /worktrees 7d$/);
  const legacy = prepareCacheBatch(reviewed.manual, [f.target], store.path);
  const kept = store.save(initial.configFingerprint, {
    ...initial.editable,
    protectedPaths: [f.target],
  });
  assert.deepEqual(scan().ready, f.targets.slice(1));
  assert.equal(reviewed.pilot.perform(), "held");
  const longer = store.save(kept.configFingerprint, {
    generatedDays: 17,
    worktreeDays: 17,
    stoppedDays: 10,
    protectedPaths: [],
  });
  assert.deepEqual(scan().ready, []);
  const changed = store.save(longer.configFingerprint, {
    ...longer.editable,
    generatedDays: 9,
    worktreeDays: 12,
  });
  const updated = scan();
  assert.deepEqual(updated.ready, f.targets);
  assert.match(
    updated.manual.activity.interpretation,
    /automation 9d, human or unattributed 14d, worktrees 12d$/,
  );
  await checkActivity(store.path, f.path, f.target);
  store.save(changed.configFingerprint, initial.editable);
  const restored = scan();
  assert.deepEqual(restored.ready, f.targets);
  assert.equal(reviewed.batch.perform(), "held");
  assert.equal(legacy.next(f.target).status, "held");
  confirmAbsent(f, restored, prepareCacheBatch, store.path);
  assert.equal(readFileSync(generatedFile(f.target), "utf8"), "disposable");
  assert.equal(readFileSync(f.configPath, "utf8"), original);
});
