import assert from "node:assert/strict";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { randomUUID } from "node:crypto";
import { report } from "../../dist/maintenance/report.js";
import { completeHistory } from "../../dist/maintenance/history-archive.js";
import { dayMs } from "../../dist/maintenance/model.js";
import { connect, context, hash } from "./host.mjs";
import { inspect } from "./inspect.mjs";
import { withJournal } from "./store.mjs";
import { batch, validateChanges } from "./bound-removal.mjs";

// Only used by separately staged fixture pairs. The binding is sealed in the
// signed worker, not selected by a scan, policy, environment or client frame.
function identity(state, expected, offset) {
  const { dir, run, inventory, pins, phase } = state;
  assert.equal(phase, "setup", "Requires a fresh setup");
  assert.equal(state.event, "observed");
  assert.equal(state.observedPhase, phase);
  assert(!state.pending && !state.remaining.length && state.scan);
  assert.match(run, /^storagebar-[a-f0-9-]{36}$/);
  assert.deepEqual(pins.expected, expected);
  assert.equal(inventory.images.length, 1);
  assert.deepEqual(inventory.images[0].tags, [run + ":base"]);
  assert.deepEqual(inventory.containers.map((c) => c.role).sort(), [
    "first",
    "second",
  ]);
  assert(inventory.containers.every((c) => c.status === "exited"));
  const fingerprint = hash(JSON.stringify({ pins, inventory, offset }));
  return { dir, run, fingerprint, offset };
}

function clock(offset) {
  assert([0, 7 * dayMs].includes(offset), "Missing or invalid test clock");
  return Date.now() + offset;
}

export function bind(dir, offset, open = connect) {
  clock(offset);
  return withJournal(dir, false, ({ state }, expected, lock) => {
    const fixture = identity(state, expected, offset);
    const client = open(dir, expected, state.pins, lock);
    assert.deepEqual(inspect(client, state), state.inventory);
    return fixture;
  });
}

function withFixture(binding, open, body) {
  const { dir, offset } = binding;
  const now = () => clock(offset);
  const started = now();
  return withJournal(dir, false, (journal, expected, lock) => {
    const { state, records } = journal;
    const initial = records.find(
      (record) =>
        record.phase === "setup" &&
        record.event === "observed" &&
        record.observedPhase === record.phase,
    );
    assert(initial, "Missing verified setup");
    assert.deepEqual(
      binding,
      identity(initial, expected, offset),
      "Foreign run",
    );
    validateChanges(records.slice(records.indexOf(initial)));
    assert(!state.pending && !state.remaining.length, "Unresolved operation");
    const client = open(dir, expected, initial.pins, lock);
    const current = inspect(client, state);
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
    const plan = readReport(dir, client, now(), current);
    assert.deepEqual(inspect(client, state), current);
    annotate(plan, current, initial, state, binding);
    return body({ plan, current, client, journal, now, started });
  });
}

function annotate(plan, current, initial, state, binding) {
  const engineId = initial.pins.expected.engineId;
  assert.deepEqual(plan.issues, []);
  assert.equal(plan.dockerHistory?.engineId, engineId);
  assert.deepEqual(
    plan.dockerHistory.objects.map((r) => r.id).sort(),
    [...current.images, ...current.containers].map((i) => i.id).sort(),
  );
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
      return visit(({ plan }) => {
        writeFileSync(
          join(fixed.dir, "observation-" + randomUUID() + ".json"),
          JSON.stringify(plan),
          { mode: 0o600, flag: "wx", flush: true },
        );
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

function readReport(dir, client, now, inventory) {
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
  return report(config, run, now);
}
