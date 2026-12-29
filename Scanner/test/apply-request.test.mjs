import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import process from "node:process";
import { URL } from "node:url";
import { randomUUID } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { test } from "node:test";
import { applyRequest } from "../dist/maintenance/apply-request.js";
import { loadConfig } from "../dist/maintenance/config.js";
import { dayMs } from "../dist/maintenance/model.js";
import { fixture } from "./cache-fixture.mjs";

function paired(f, plan = JSON.parse(readFileSync(f.file, "utf8"))) {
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

function inFixture(f, program, input) {
  const result = execFileSync(
    process.execPath,
    ["--input-type=module", "--eval", program],
    {
      env: f.env,
      input: JSON.stringify(input),
      encoding: "utf8",
      timeout: 30_000,
    },
  );
  return JSON.parse(result);
}

test("explicit config matches the worker only with the same home and protections", (t) => {
  const f = fixture(t, "separate");
  const config = f.configPath;
  const session = new URL(
    "../dist/maintenance/cache-session.js",
    import.meta.url,
  );
  const plan = inFixture(
    f,
    `
    import { randomUUID } from "node:crypto";
    import { readFileSync } from "node:fs";
    import { createCacheSession } from ${JSON.stringify(session.href)};
    const config = JSON.parse(readFileSync(0, "utf8"));
    const scan = createCacheSession(config, undefined, "batches", () => true);
    const { report } = scan({ operation: "scan", requestID: randomUUID() });
    console.log(Buffer.from(report, "base64").toString());
  `,
    config,
  );
  assert.match(plan.activity.interpretation, /worktrees 7d$/);
  assert.equal(loadConfig(config).worktreeDays, 30);
  const { snapshot } = paired(f, plan);
  const raw = JSON.stringify(snapshot);
  assert.throws(() => applyRequest(raw, { config }), /policy changed.*HOME/);
  const module = new URL(
    "../dist/maintenance/apply-request.js",
    import.meta.url,
  );
  const check = () =>
    inFixture(
      f,
      `
    import { readFileSync } from "node:fs";
    import { applyRequest } from ${JSON.stringify(module.href)};
    const {raw, config, plan} = JSON.parse(readFileSync(0, "utf8"));
    try {
      console.log(JSON.stringify(applyRequest(raw, {config, report: plan})));
    } catch (error) {
      console.log(JSON.stringify({error: error.message}));
    }
  `,
      { raw, config, plan },
    );
  assert.deepEqual(check().targets, f.targets);
  const data = JSON.parse(readFileSync(config, "utf8"));
  writeFileSync(
    config,
    JSON.stringify({ ...data, protectedPaths: [f.target] }),
  );
  assert.match(check().error, /policy changed/);
  assert(f.targets.every(existsSync));
});
