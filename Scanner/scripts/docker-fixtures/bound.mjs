import assert from "node:assert/strict";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { randomUUID } from "node:crypto";
import { report } from "../../dist/maintenance/report.js";
import { dayMs } from "../../dist/maintenance/model.js";
import { connect, context, hash } from "./host.mjs";
import { inspect } from "./inspect.mjs";
import { withJournal } from "./store.mjs";

// Only used by separately staged fixture pairs. The binding is sealed in the
// signed worker, not selected by a scan, policy, environment or client frame.
function identity(state, expected) {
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
  return { dir, run, fingerprint: hash(JSON.stringify({ pins, inventory })) };
}

function clock(offset) {
  assert([0, 7 * dayMs].includes(offset), "Missing or invalid test clock");
  return Date.now() + offset;
}

export function bind(dir, offset, open = connect) {
  clock(offset);
  return withJournal(dir, false, ({ state }, expected, lock) => {
    const fixture = identity(state, expected);
    const client = open(dir, expected, state.pins, lock);
    assert.deepEqual(inspect(client, state), state.inventory);
    return { ...fixture, offset };
  });
}

function inventory(binding, open) {
  const { dir, offset } = binding;
  clock(offset);
  return withJournal(dir, false, ({ state }, expected, lock) => {
    assert.deepEqual(
      binding,
      { ...identity(state, expected), offset },
      "Foreign run",
    );
    const client = open(dir, expected, state.pins, lock);
    const verify = () =>
      assert.deepEqual(inspect(client, state), state.inventory);
    verify();
    const result = readReport(dir, client, offset, state.inventory);
    verify();
    assert.deepEqual(result.issues, []);
    assert.equal(result.dockerHistory?.engineId, expected.engineId);
    assert.deepEqual(
      result.dockerHistory.objects.map((r) => r.id).sort(),
      [...state.inventory.images, ...state.inventory.containers]
        .map((i) => i.id)
        .sort(),
    );
    for (const c of state.inventory.containers) {
      const entry = result.entries.find(
        (row) => row.target === c.name + " (" + c.id + ")",
      );
      assert.equal(entry?.finishedAt, c.finishedAt);
    }
    writeFileSync(
      join(dir, "observation-" + randomUUID() + ".json"),
      JSON.stringify(result),
      { mode: 0o600, flag: "wx", flush: true },
    );
    return result;
  });
}

export function provider(binding, open = connect) {
  const fixed = Object.freeze({ ...binding });
  return {
    inventory: () => inventory(fixed, open),
    prepare() {
      throw new Error("Read-only fixture");
    },
  };
}

function readReport(dir, client, offset, inventory) {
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
  return report(config, run, clock(offset));
}
