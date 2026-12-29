import assert from "node:assert/strict";
import { test } from "node:test";
import { inventoryDocker } from "../dist/maintenance/docker.js";
import { historyFromPlan } from "../dist/maintenance/history.js";
import { dayMs } from "../dist/maintenance/model.js";
import { imageSelections } from "../dist/maintenance/review-plan.js";

const start = Date.parse("2026-10-01T12:00:00Z");
const boundary = start + 30 * dayMs;
const image = "sha256:" + "a".repeat(64);
const other = "sha256:" + "b".repeat(64);
const container = "c".repeat(64);
const iso = (time) => new Date(time).toISOString();

// Replay only read commands. Duplicate IDs simulate multiple tags.
function inventory(now, previous, options = {}) {
  const { ids = [image, other, image], stopped = false } = options;
  const engine = options.engine ?? "original-engine";
  const row = [
    container,
    "/fixture",
    "exited",
    iso(start),
    {},
    [],
    "no",
    1,
    image,
  ];
  const outputs = new Map([
    ["context inspect", JSON.stringify("unix:///tmp/fixture.sock")],
    ["container ls", stopped ? container : ""],
    ["container inspect", row.map((field) => JSON.stringify(field)).join("\t")],
    ["image ls", ids.join("\n")],
    [
      "system df",
      JSON.stringify({ Type: "Images", Size: "1GB", Reclaimable: "1GB" }),
    ],
  ]);
  let reads = 0;
  const unexpected = [];
  const run = (program, args) => {
    const command = args.slice(2, 4).join(" ");
    const output =
      command === "info --format"
        ? ++reads === 1
          ? engine
          : (options.finalEngine ?? engine)
        : outputs.get(command);
    if (program !== "docker" || output === undefined) unexpected.push(args);
    return { status: 0, output };
  };
  const result = inventoryDocker(
    { orbStack: true, stoppedDays: 7 },
    run,
    now,
    previous,
  );
  assert.deepEqual(unexpected, []);
  return result;
}

function scan(now, previous, options) {
  const result = inventory(now, previous, options);
  assert.deepEqual(result.issues, []);
  return result.dockerHistory;
}

function daily(days) {
  const records = [];
  for (let day = 0; day <= days; day++) {
    const dockerHistory = scan(start + day * dayMs, records);
    const plan = {
      dockerHistory,
      observedAt: dockerHistory.observedAt,
      mode: "plan",
      schemaVersion: 2,
    };
    records.unshift(historyFromPlan(JSON.parse(JSON.stringify(plan))));
  }
  return records;
}

function selection(dockerHistory, records) {
  return imageSelections(
    {
      mode: "plan",
      schemaVersion: 2,
      issues: [],
      entries: dockerHistory.objects
        .filter((row) => row.kind === "container")
        .map((row) => ({
          resource: "container",
          target: "/fixture (" + row.id + ")",
          action: "remove",
          decision: "hold",
          reasons: ["Stopped"],
        })),
      disk: { freeBytes: 1 },
      activity: { available: true },
      dockerHistory,
      observedAt: dockerHistory.observedAt,
    },
    dockerHistory.observedAt,
    records,
  );
}

test("review uses elapsed time for each distinct image at the 30-day boundary", () => {
  const prior = daily(29);
  for (const offset of [-1, 0, 1]) {
    const { selected, held } = selection(scan(boundary + offset, prior), prior);
    assert.deepEqual(
      selected.map((item) => item.target),
      offset < 0 ? [] : [image, other],
    );
    assert.equal(
      held["Less than 30 days continuously unreferenced"],
      offset < 0 ? 2 : 0,
    );
    for (const item of selected) {
      assert.match(item.reason, /2026-10-01T12:00:00.000Z/);
      assert.equal(item.estimatedBytes, null);
    }
  }
});

test("a stopped container restarts only its own image clock after detachment", () => {
  const prior = daily(29);
  const referenced = scan(boundary, prior, { stopped: true });
  assert.equal(selection(referenced, prior).held.referenced, 1);
  prior.unshift(referenced);
  const detached = scan(boundary + dayMs, prior);
  const row = detached.objects.find((entry) => entry.id === image);
  assert.equal(row.firstSeen, iso(start));
  assert.equal(row.lastUsed, iso(boundary));
  assert.equal(row.since, iso(boundary + dayMs));
  assert.deepEqual(
    selection(detached, prior).selected.map((item) => item.target),
    [other],
  );
});

test("a missing image loses its previous interval even on the same engine", () => {
  const prior = daily(29);
  prior.unshift(scan(boundary, prior, { ids: [other] }));
  const restored = scan(boundary + dayMs, prior);
  assert.deepEqual(
    selection(restored, prior).selected.map((item) => item.target),
    [other],
  );
  const row = restored.objects.find((entry) => entry.id === image);
  assert.equal(row.firstSeen, restored.observedAt);
  assert.equal(row.since, restored.observedAt);
});

test("non-advancing time, a gap over 36 hours or an unknown engine break continuity", () => {
  const prior = daily(30);
  const interval = 36 * 3_600_000;
  assert.equal(
    selection(scan(boundary + interval, prior), prior).selected.length,
    2,
  );
  for (const current of [
    scan(boundary + 1),
    scan(boundary, prior),
    scan(boundary - 1, prior),
    scan(boundary + interval + 1, prior),
    scan(boundary + 1, prior, { engine: "replacement-engine" }),
    scan(boundary + 1, { ...prior[0], engineId: undefined }),
  ]) {
    assert.equal(
      current.objects.some((row) => row.review),
      false,
    );
    for (const row of current.objects)
      assert.equal(row.since, current.observedAt);
  }
});

test("an engine switch during inventory or a missing referenced image invalidates history", () => {
  const prior = daily(30);
  for (const result of [
    inventory(boundary + 1, prior, { finalEngine: "replacement-engine" }),
    inventory(boundary + 1, prior, { ids: [other], stopped: true }),
  ]) {
    assert.ok(result.issues.length);
    assert.equal(result.dockerHistory, undefined);
  }
});
