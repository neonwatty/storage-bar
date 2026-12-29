import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { test } from "node:test";
import { applyRequest } from "../dist/maintenance/apply-request.js";
import { configFingerprint, loadConfig } from "../dist/maintenance/config.js";
import { dayMs } from "../dist/maintenance/model.js";
import { fixture } from "./cache-fixture.mjs";

function paired(f) {
  const plan = JSON.parse(readFileSync(f.file, "utf8"));
  const review = {
    observationID: randomUUID(),
    engine: plan.dockerHistory.engineId,
    policyFingerprint: plan.reviewPolicy.configFingerprint,
  };
  const snapshot = {
    schemaVersion: 6,
    review,
    observedAt: plan.observedAt,
    freeBytes: plan.disk.freeBytes,
    candidates: f.targets.map((target) => ({
      resource: "generated-output",
      target,
      idleDays: 16,
      estimatedBytes: 512,
    })),
    receipts: [],
    held: [],
  };
  return { snapshot, plan, review };
}

test("legacy cache selectors narrow an exact app review without granting authority", (t) => {
  const f = fixture(t, true);
  const { snapshot, plan, review } = paired(f);
  const raw = JSON.stringify(snapshot);
  const observation = review.observationID;
  assert.deepEqual(applyRequest(raw, { report: plan }), {
    observation,
    targets: f.targets,
  });
  assert.deepEqual(applyRequest(raw, { report: plan, target: f.target }), {
    observation,
    targets: [f.target],
  });
  assert.throws(() => applyRequest(raw, { target: f.path }));
  for (const change of [
    { observedAt: new Date(Date.now() - dayMs - 1).toISOString() },
    { review: { ...review, engine: "other" } },
    { review: { ...review, policyFingerprint: "a".repeat(64) } },
    { fixtureOffsetMilliseconds: dayMs },
    { candidates: [...snapshot.candidates].reverse() },
    { schemaVersion: 5 },
  ])
    assert.throws(() =>
      applyRequest(JSON.stringify({ ...snapshot, ...change }), {
        report: plan,
      }),
    );
  for (const change of [
    { issues: ["missing"] },
    { activity: { available: false } },
    { observedAt: new Date(Date.parse(plan.observedAt) - 1).toISOString() },
  ])
    assert.throws(() => applyRequest(raw, { report: { ...plan, ...change } }));
  assert(f.targets.every(existsSync));
});

test("explicit apply config uses the worker's seven-day override and rejects a new protection", (t) => {
  const f = fixture(t);
  const { snapshot } = paired(f);
  const config = f.configPath;
  const effective = loadConfig(config, "batches");
  assert.equal(effective.worktreeDays, 7);
  assert.equal(loadConfig(config).worktreeDays, 30);
  snapshot.review.policyFingerprint = configFingerprint(effective);
  const raw = JSON.stringify(snapshot);
  assert.deepEqual(applyRequest(raw, { config }).targets, f.targets);
  const data = JSON.parse(readFileSync(config, "utf8"));
  writeFileSync(
    config,
    JSON.stringify({ ...data, protectedPaths: [f.target] }),
  );
  assert.throws(() => applyRequest(raw, { config }), /policy changed/);
  assert(f.targets.every(existsSync));
});
