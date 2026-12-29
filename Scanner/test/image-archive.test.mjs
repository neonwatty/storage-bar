import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { execPath } from "node:process";
import {
  mkdirSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { history, historyFromPlan } from "../dist/maintenance/history.js";
import { manualHistory } from "../dist/maintenance/history-archive.js";
import { dayMs } from "../dist/maintenance/model.js";
import { review } from "../dist/maintenance/review.js";
import { scanFixture } from "./scan-fixture.mjs";
import { writeArchive } from "./image-archive.mjs";

const image = "sha256:" + "a".repeat(64);
const engine = "storagebar-fixture-engine";
const now = Date.parse("2026-12-29T06:59:00Z");
const stamp = (days) => new Date(now - days * dayMs).toISOString();
const first = stamp(30);
const read = (file) => JSON.parse(readFileSync(file, "utf8"));

function fixture(t, days = 30, includeContainer = false) {
  const f = scanFixture(t, { includeContainer });
  mkdirSync(f.reports);
  const current = history(now, [], [image], engine);
  const files = writeArchive(f.reports, current, days);
  const scan = () =>
    history(now, [], [image], engine, manualHistory(files[0], now)).objects[0];
  return { f, files, scan };
}

async function both(f) {
  const manual = await f.start("manual", { fixedClock: true }).closed;
  const daily = await f.start("scheduled", { fixedClock: true }).closed;
  assert.equal(manual.code, 0, manual.stderr);
  assert.equal(daily.code, 0, daily.stderr);
  const file = join(f.reports, "2026-12-28.json");
  const scheduled = read(file);
  const scan = JSON.parse(manual.stdout);
  assert.deepEqual(scan.dockerHistory, scheduled.dockerHistory);
  assert.deepEqual(scan.entries, scheduled.entries);
  return {
    file,
    scheduled,
    row: scan.entries.find((e) => e.resource === "image"),
  };
}

test("manual, daily and CLI image review require the same independent observations", async (t) => {
  const { f, files } = fixture(t);
  const before = files.map((file) => readFileSync(file, "utf8"));
  const { file, scheduled, row } = await both(f);
  assert.deepEqual(row, {
    resource: "image",
    target: image,
    decision: "candidate",
    action: "review",
    estimatedBytes: null,
    lastActivityAt: null,
    reasons: [`Observed unreferenced since ${first}`],
  });
  assert.equal(scheduled.dockerHistory.objects[0].since, first);
  assert.equal(scheduled.monitoring.candidates, 1);
  const { targets } = review(file, "image", now);
  assert.deepEqual(targets, [
    {
      target: image,
      bucket: "image",
      action: "review",
      estimatedBytes: null,
      reason: row.reasons[0],
    },
  ]);
  assert.deepEqual(
    files.map((file) => readFileSync(file, "utf8")),
    before,
  );
  rmSync(files[15]);
  assert.deepEqual(review(file, "image", now).targets, []);
});

test("one record claiming a 30-day start cannot qualify in either scan or CLI review", async (t) => {
  const { f, files } = fixture(t, 1);
  const yesterday = read(files[0]);
  Object.assign(yesterday.dockerHistory.objects[0], {
    firstSeen: first,
    since: first,
    review: true,
  });
  writeFileSync(files[0], JSON.stringify(yesterday));
  assert.deepEqual(review(files[0], "image", now).targets, []);
  const { file, scheduled, row } = await both(f);
  assert.equal(row.decision, "hold");
  assert.equal(row.estimatedBytes, null);
  assert.match(row.reasons[0], /fewer than 30 days/);
  assert.equal(scheduled.dockerHistory.objects[0].since, stamp(1));
  assert.deepEqual(review(file, "image", now).targets, []);
});

test("a stopped reference is held at both entry points and survives archive replay", async (t) => {
  const { f } = fixture(t, 30, true);
  const { file, scheduled, row } = await both(f);
  assert.equal(row.decision, "hold");
  assert.match(row.reasons[0], /Referenced by a container/);
  assert.equal(scheduled.dockerHistory.objects[0].image, image);
  assert.equal(review(file, "image", now).holds.referenced, 1);
  const [detached] = history(
    now + dayMs,
    [],
    [image],
    engine,
    manualHistory(file, now + dayMs),
  ).objects;
  assert.equal(detached.review, false);
  assert.equal(detached.lastUsed, stamp(0));
  assert.equal(detached.since, stamp(-1));
});

test("missing or malformed observations inside the archive cut off the older interval", (t) => {
  const { files, scan } = fixture(t);
  const middle = files[14];
  const original = read(middle);
  const history = original.dockerHistory;
  const [row] = history.objects;
  const stopped = {
    id: "b".repeat(64),
    kind: "container",
    state: "exited",
    image,
  };
  assert.equal(scan().review, true);
  for (const change of [
    { issues: ["partial"] },
    { mode: "apply" },
    { schemaVersion: 1 },
    { disk: null },
    { activity: { available: false } },
    { observedAt: undefined },
    { observedAt: stamp(0) },
    { dockerHistory: { ...history, engineId: undefined } },
    { dockerHistory: { ...history, engineId: "new-engine" } },
    { dockerHistory: { ...history, objects: [] } },
    { dockerHistory: { ...history, objects: [row, row] } },
    {
      dockerHistory: {
        ...history,
        objects: [{ ...row, id: image.slice(0, -1) }],
      },
    },
    {
      dockerHistory: {
        ...history,
        objects: [{ ...row, state: "referenced" }, stopped],
      },
    },
    { dockerHistory: { ...history, objects: [row, stopped] } },
    ...[undefined, "2026-11-31T06:59:00Z", stamp(-1), stamp(14)].map(
      (observedAt) => ({
        observedAt,
        dockerHistory: { ...history, observedAt },
      }),
    ),
  ]) {
    writeFileSync(middle, JSON.stringify({ ...original, ...change }));
    const result = scan();
    assert.equal(result.review, false);
    assert.equal(result.since, stamp(14));
  }
  writeFileSync(middle, "{");
  assert.equal(scan().since, stamp(14));
  rmSync(middle);
  assert.equal(scan().since, stamp(14));
  symlinkSync(files[15], middle);
  assert.equal(scan().since, stamp(14));
});

test("an interior gap of 36 hours qualifies, an extra millisecond breaks the chain", (t) => {
  const { files, scan } = fixture(t);
  const file = files[14];
  const record = read(file);
  for (const offset of [0, 1]) {
    const at = new Date(now - 15.5 * dayMs - offset).toISOString();
    record.observedAt = at;
    record.dockerHistory.observedAt = at;
    writeFileSync(file, JSON.stringify(record));
    const row = scan();
    assert.equal(row.review, offset === 0);
    assert.equal(row.since, offset === 0 ? first : stamp(14));
  }
});

test("the CLI declines image rechecks before loading a config or calling Docker", (t) => {
  const { f, files } = fixture(t);
  const cli = join(import.meta.dirname, "../dist/maintenance/cli.js");
  const run = spawnSync(
    execPath,
    [
      cli,
      "recheck",
      "--bucket",
      "image",
      "--target",
      image,
      "--report",
      files[0],
    ],
    {
      env: f.inventoryEnv,
      encoding: "utf8",
    },
  );
  assert.equal(run.status, 1);
  assert.equal(run.stdout, "");
  assert.match(run.stderr, /review-only/);
  assert.deepEqual(f.events(), []);
  const probe = spawnSync(
    "docker",
    ["--context", "orbstack", "context", "inspect"],
    { env: f.inventoryEnv },
  );
  assert.equal(probe.status, 0);
  assert.deepEqual(f.events(), ["direct enter"]);
});

test("a legacy container with an unknown image breaks only image proof", (t) => {
  const { files, scan } = fixture(t);
  const yesterday = read(files[0]);
  const id = "b".repeat(64);
  yesterday.entries.push({
    resource: "container",
    action: "remove",
    decision: "hold",
    reasons: ["Reference"],
    target: "/job (" + id + ")",
  });
  yesterday.dockerHistory.objects.push({
    id,
    kind: "container",
    state: "exited",
  });
  writeFileSync(files[0], JSON.stringify(yesterday));
  assert.equal(historyFromPlan(yesterday).engineId, engine);
  assert.equal(scan().since, stamp(0));
  const other = "sha256:" + "c".repeat(64);
  yesterday.dockerHistory.objects.at(-1).image = other;
  yesterday.dockerHistory.objects.push({
    kind: "image",
    id: other,
    state: "referenced",
  });
  writeFileSync(files[0], JSON.stringify(yesterday));
  assert.equal(scan().review, true);
});

test("a manual scan cannot bypass an intervening dated report or a missing day", (t) => {
  const { f, files, scan } = fixture(t);
  const justAfterMidnight = now + 2 * 60_000;
  assert.equal(manualHistory(files[0], justAfterMidnight), undefined);
  writeFileSync(join(f.reports, "2026-12-28.json"), "{");
  assert.equal(scan().since, stamp(0));
});

test("a saved observation with incomplete activity cannot qualify an image", (t) => {
  const { f } = fixture(t);
  const file = join(f.reports, "saved.json");
  const plan = {
    observedAt: stamp(0),
    mode: "plan",
    schemaVersion: 2,
    entries: [],
    issues: [],
    activity: { available: false },
    disk: { freeBytes: 1 },
    dockerHistory: history(now, [], [image], engine),
  };
  writeFileSync(file, JSON.stringify(plan));
  assert.throws(() => review(file, "image", now), /Invalid Docker history/);
});
