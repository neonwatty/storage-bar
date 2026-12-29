import assert from "node:assert/strict";
import { test } from "node:test";
import { readFileSync, writeFileSync, unlinkSync } from "node:fs";
import { join } from "node:path";
import { dayMs } from "../dist/maintenance/model.js";
import { provider } from "../scripts/docker-fixtures/bound.mjs";
import { archive } from "../scripts/docker-fixtures/bound-history.mjs";
import { withJournal } from "../scripts/docker-fixtures/store.mjs";
import { pair, ready } from "./docker-image-pair.mjs";

test("one signed pair observes both stops, then 30 new unreferenced days and exact image absence", (t) => {
  const { engine, scan, fresh, advance, base, entry, tick, approve, binding } =
    pair(t, "setup");
  const [first, second] = engine.containers.map((c) => c.Id);
  const initial = scan();
  assert.equal(initial.fixtureOffset, 0);
  assert.equal(initial.fixtureFingerprint, binding.fingerprint);
  assert(initial.entries.every((e) => e.decision === "hold"));
  const seven = 7 * dayMs;
  advance(seven);
  const stops = fresh();
  assert.equal(stops.fixtureOffset, seven);
  assert.equal(entry(stops, first).decision, "candidate");
  tick();
  assert.equal(approve(first).perform().status, "removed");
  const skipped = fresh();
  assert.equal(entry(skipped, second).decision, "candidate");
  assert.deepEqual(entry(skipped).reasons, ["Referenced by a container"]);
  tick();
  assert.equal(approve(second).perform().status, "removed");
  const start = fresh();
  assert.equal(entry(start).decision, "hold");
  assert.deepEqual(engine.containers, []);
  for (let day = 1; day < 30; day++) advance(seven + day * dayMs);
  const early = advance(37 * dayMs - 1);
  assert.equal(entry(early).decision, "hold");
  assert.equal(entry(early).action, "review");
  const boundary = advance(37 * dayMs);
  assert.equal(entry(boundary).decision, "candidate");
  assert.equal(entry(boundary).imageIdentity.since, start.observedAt);
  assert.equal(entry(fresh()).action, "remove");
  const again = fresh();
  assert.deepEqual(entry(again), entry(boundary));
  assert.deepEqual(engine.effects, [
    ["container", "rm", first],
    ["container", "rm", second],
  ]);
  const { perform } = approve(base);
  tick();
  assert.equal(perform().status, "removed");
  assert.deepEqual(engine.images, []);
  assert.deepEqual(fresh().entries, []);
  assert.equal(engine.run("verify-empty").phase, "closed");
  assert.throws(perform, /unavailable/);
  assert.equal(engine.effects.length, 4);
});

test("the private clock cannot be set by a scan, reused, rewound, or switched after approval", (t) => {
  const { engine, base, approve, advance, scan } = ready(t);
  assert.throws(() => advance(30 * dayMs), /must advance/);
  assert.throws(() => advance(0), /must advance/);
  for (const n of [-1, 0.5, 45 * dayMs + 1])
    assert.throws(() => advance(n), /clock/);
  const { perform } = approve(base);
  advance(30 * dayMs + 10);
  assert.equal(perform().status, "held");
  assert.throws(() => scan({ fixtureOffset: 0 }), /unavailable/);
  assert.deepEqual(engine.effects, []);
});

test("one unsupported carried date, repeated time, and a dated gap cannot promote an image", (t) => {
  const { engine, scan, advance, entry, tick, binding } = pair(t);
  const first = scan();
  const forged = new Date(
    Date.parse(first.observedAt) - 35 * dayMs,
  ).toISOString();
  tick();
  first.observedAt = first.dockerHistory.observedAt = new Date(
    Date.now(),
  ).toISOString();
  for (const sample of first.dockerHistory.objects) {
    sample.firstSeen = sample.since = forged;
    sample.review = true;
  }
  withJournal(engine.dir, false, (journal) =>
    archive({ journal, plan: first }),
  );
  const read = () => provider(binding, engine.connect).inventory();
  assert.throws(read, /Non-advancing/);
  tick();
  const second = read();
  assert.equal(entry(second).decision, "hold");
  assert(
    second.dockerHistory.objects.every((sample) => sample.since !== forged),
  );
  // Skip the entire next Phoenix date despite a gap smaller than 36h.
  const late = advance(13 * 3_600_000);
  const skipped = advance(39 * 3_600_000);
  assert.equal(
    Date.parse(skipped.observedAt) - Date.parse(late.observedAt),
    26 * 3_600_000,
  );
  assert(
    skipped.dockerHistory.objects.every(
      (sample) => sample.since === skipped.observedAt,
    ),
  );
  const gap = advance(39 * 3_600_000 + 36 * 3_600_000 + 1);
  assert(
    gap.dockerHistory.objects.every(
      (sample) => sample.since === gap.observedAt,
    ),
  );
  assert.deepEqual(engine.effects, []);
});

test("edited or missing independent proof blocks an approved image, including on the same day", (t) => {
  for (const failure of ["edited", "missing", "same-day"]) {
    const { engine, base, approve } = ready(t);
    const { perform } = approve(base);
    const records = engine
      .events()
      .filter((row) => row.event === "observation");
    const record = failure === "same-day" ? records.at(-1) : records[15];
    const file = join(engine.dir, record.observation.file);
    if (failure === "edited") {
      const plan = JSON.parse(readFileSync(file));
      plan.dockerHistory.objects[0].state = "referenced";
      writeFileSync(file, JSON.stringify(plan));
    } else unlinkSync(file);
    assert.equal(perform().status, "held");
    assert.deepEqual(engine.effects, []);
  }
});

test("a stale, future or non-advancing signed observation never authorizes an image", (t) => {
  for (const delta of [dayMs + 1, -10, -1]) {
    const { engine, base, tick, approve } = ready(t);
    tick(delta);
    assert.equal(approve(base).perform().status, "held");
    assert.deepEqual(engine.effects, []);
  }
});
