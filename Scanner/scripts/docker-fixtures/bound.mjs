import assert from "node:assert/strict";
import { report } from "../../dist/maintenance/report.js";
import { completeHistory } from "../../dist/maintenance/history-archive.js";
import { dayMs } from "../../dist/maintenance/model.js";
import { connect, context, hash } from "./host.mjs";
import { inspect } from "./inspect.mjs";
import { withJournal } from "./store.mjs";
import { batch, validateChanges } from "./bound-removal.mjs";
import { archive, compareHistory, controlledClock } from "./bound-history.mjs";
import { annotateImages } from "./bound-image.mjs";

const phases = ["setup", "controls", "images"];

// Only used by separately staged fixture pairs. The binding is sealed in the
// signed worker, not selected by a scan, policy, environment or client frame.
function identity(state, expected, offset, imageHistory) {
  const { dir, run, inventory, pins, phase } = state;
  if (imageHistory) {
    assert.equal(offset, 0, "Invalid initial clock");
    assert(phases.includes(phase), "Requires fresh image fixtures");
  } else assert.equal(phase, "setup", "Requires a fresh setup");
  assert.equal(state.event, "observed");
  assert.equal(state.observedPhase, phase);
  assert(!state.pending && !state.remaining.length && state.scan);
  assert.match(run, /^storagebar-[a-f0-9-]{36}$/);
  assert.deepEqual(pins.expected, expected);
  const base = inventory.images.find((i) => !i.sibling);
  if (phase === "setup") {
    assert.equal(inventory.images.length, 1);
    assert.deepEqual(base.tags, [run + ":base"]);
    assert.deepEqual(inventory.containers.map((c) => c.role).sort(), [
      "first",
      "second",
    ]);
  } else {
    assert.equal(inventory.images.length, 2);
    assert.deepEqual(base.tags, [run + ":alias", run + ":base"]);
    assert.deepEqual(
      inventory.containers.map((c) => c.role),
      phase === "controls" ? ["plain"] : [],
    );
  }
  assert(inventory.containers.every((c) => c.status === "exited"));
  const mode = imageHistory ? { imageHistory: true } : {};
  const fingerprint = hash(
    JSON.stringify({ pins, inventory, offset, ...mode }),
  );
  return { dir, run, fingerprint, offset, ...mode };
}

function clock(offset) {
  assert([0, 7 * dayMs].includes(offset), "Missing or invalid test clock");
  return Date.now() + offset;
}

export function bind(dir, offset, open = connect, imageHistory = false) {
  clock(offset);
  return withJournal(dir, false, ({ state }, expected, lock) => {
    const fixture = identity(state, expected, offset, imageHistory);
    const client = open(dir, expected, state.pins, lock);
    assert.deepEqual(inspect(client, state), state.inventory);
    return fixture;
  });
}

function withFixture(binding, open, body, advance) {
  const { dir, offset, imageHistory } = binding;
  clock(offset);
  const start = Date.now();
  return withJournal(dir, false, (journal, expected, lock) => {
    const { state, records } = journal;
    const initial = records.find(
      (record) =>
        phases.includes(record.phase) &&
        record.event === "observed" &&
        record.observedPhase === record.phase,
    );
    assert(initial, "Missing verified setup");
    const signed = identity(initial, expected, offset, imageHistory);
    if (advance === undefined) assert.deepEqual(binding, signed, "Foreign run");
    const changes = records.slice(records.indexOf(initial));
    validateChanges(changes);
    if (!imageHistory)
      assert(
        !changes.some((record) => record.event === "observation"),
        "Different test clock",
      );
    assert(!state.pending && !state.remaining.length, "Unresolved operation");
    const timing = imageHistory
      ? controlledClock(signed, changes, advance)
      : { now: () => clock(offset), offset };
    const started = start + timing.offset;
    const client = open(dir, expected, initial.pins, lock);
    const current = inspect(client, state);
    compareInventory(current, state);
    const when = timing.now();
    const plan = readReport(
      dir,
      client,
      when,
      current,
      timing.previous?.(when),
    );
    assert.deepEqual(inspect(client, state), current);
    annotate(plan, current, initial, state, signed);
    if (imageHistory) {
      plan.fixtureOffset = timing.offset;
      plan.fixtureFingerprint = signed.fingerprint;
      annotateImages(plan, current, signed);
    }
    return body({ plan, current, client, journal, now: timing.now, started });
  });
}

// Separate operator entry point. No wire request accepts an offset or path.
export function observe(dir, offset, open = connect) {
  assert(Number.isSafeInteger(offset), "Invalid clock offset");
  return withFixture(
    { dir, offset: 0, imageHistory: true },
    open,
    archive,
    offset,
  );
}

function compareInventory(current, state) {
  // An otherwise unchanged container may have exited again. Its new stop
  // cannot be approved under this binding, even with the test clock offset.
  assert.deepEqual(
    current,
    {
      ...state.inventory,
      containers: state.inventory.containers.map((item, i) => ({
        ...item,
        finishedAt: current.containers[i]?.finishedAt,
      })),
    },
    "Fixture inventory changed",
  );
  assert(
    current.images.every((image) => image.tags.length),
    "Unproven pull ownership",
  );
}

function annotate(plan, current, initial, state, binding) {
  const engineId = initial.pins.expected.engineId;
  assert.deepEqual(plan.issues, []);
  compareHistory(plan.dockerHistory, current, engineId);
  for (const { name, id, image, finishedAt } of current.containers) {
    const row = plan.entries.find(
      (entry) => entry.target === name + " (" + id + ")",
    );
    assert.equal(row?.finishedAt, finishedAt);
    assert.equal(row.action, "remove");
    row.target = id;
    row.containerName = name;
    const original = initial.inventory.containers.find((c) => c.id === id);
    const recorded = state.inventory.containers.find((c) => c.id === id);
    if (
      original.finishedAt !== finishedAt ||
      recorded.finishedAt !== finishedAt
    ) {
      row.decision = "hold";
      row.reasons = ["Container stop changed since fixture setup"];
    } else if (row.decision === "candidate") {
      const { run, fingerprint } = binding;
      row.containerIdentity = { name, image, engineId, run, fingerprint };
    }
  }
  assert(completeHistory(plan), "Incomplete container history");
}

export function provider(binding, open = connect) {
  const fixed = Object.freeze({ ...binding });
  const visit = (body) => withFixture(fixed, open, body);
  let review;
  return {
    inventory() {
      review = undefined;
      return visit((fixture) => {
        const plan = archive(fixture);
        review = globalThis.structuredClone(plan);
        return plan;
      });
    },
    prepare(plan, targets, _path, mode, authorized) {
      assert(mode === "batches" && authorized?.() === true, "Missing claim");
      assert(review, "Missing review");
      assert.deepEqual(plan, review);
      const snapshot = review;
      review = undefined;
      return batch(snapshot, targets, visit, authorized);
    },
  };
}

function readReport(dir, client, now, inventory, previous) {
  const config = {
    repositories: [],
    protectedPaths: [],
    codexWorktreeRoots: [],
    diskPath: dir,
    activityFile: null,
    orbStack: true,
    generatedDays: 7,
    worktreeDays: 7,
    stoppedDays: 7,
    warnFreeGB: 20,
    criticalFreeGB: 10,
  };
  const run = (program, args) => {
    assert.equal(program, "docker");
    assert.deepEqual(args.slice(0, 2), context);
    const command = args.slice(2);
    assert(
      [
        "context inspect",
        "info --format",
        "container ls",
        "image ls",
        "container inspect",
        "system df",
      ].includes(command.slice(0, 2).join(" ")),
    );
    const output = client.docker(command).toString();
    if (command[1] === "ls") {
      // The scanner uses this list to issue its own batched inspections.
      // Check membership before it can request details for a new arrival.
      const expected = inventory[command[0] + "s"].map((item) => item.id);
      const ids = new Set(output.split(/\s+/).filter(Boolean));
      assert.deepEqual(ids, new Set(expected), "Fixture inventory changed");
    }
    return { status: 0, output };
  };
  return report(config, run, now, previous);
}
