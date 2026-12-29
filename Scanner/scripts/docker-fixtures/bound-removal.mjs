import assert from "node:assert/strict";
import { isDeepStrictEqual } from "node:util";
import { dayMs } from "../../dist/maintenance/model.js";
import { container, inspect } from "./inspect.mjs";
import { removeImage, validateImageChange } from "./bound-image.mjs";

function without(inventory, id) {
  return {
    images: inventory.images,
    containers: inventory.containers.filter((c) => c.id !== id),
  };
}

// Replay only the fixture tool's verified restart and reviewed removals.
// Missing IDs by themselves are never a successful removal or a new baseline.
export function validateChanges(records) {
  let prior = records[0];
  let restarted = false;
  for (const record of records.slice(1)) {
    assert.equal(record.run, prior.run);
    assert.equal(record.dir, prior.dir);
    assert.deepEqual(record.pins, prior.pins);
    assert(
      record.phase === prior.phase ||
        (prior.phase === "setup" && record.phase === "restart"),
      "Fixture retired",
    );
    if (!isDeepStrictEqual(record.inventory, prior.inventory)) {
      assert(["verified", "reconciled"].includes(record.event));
      const { step, args, reviewed } = prior.pending;
      if (step === "remove-image") {
        validateImageChange(prior, record.inventory);
        prior = record;
        continue;
      }
      const item = prior.inventory.containers.find((c) => c.id === args.at(-1));
      assert(item, "Unlisted target");
      if (record.phase === "restart" && step === "start-first") {
        assert(!restarted && item.role === "first");
        restarted = true;
        assert.deepEqual(args, ["container", "start", "--attach", item.id]);
        const { finishedAt } = record.inventory.containers.find(
          (c) => c.id === item.id,
        );
        assert.notEqual(finishedAt, item.finishedAt);
        assert.deepEqual(record.inventory, {
          ...prior.inventory,
          containers: prior.inventory.containers.map((c) =>
            c === item ? { ...item, finishedAt } : c,
          ),
        });
      } else {
        assert(reviewed === true && step === "remove-" + item.role);
        assert.deepEqual(args, ["container", "rm", item.id]);
        assert.deepEqual(record.inventory, without(prior.inventory, item.id));
      }
    }
    prior = record;
  }
}

function fresh({ now, started }, observed, authorized) {
  const when = now();
  return (
    observed <= started &&
    started <= when &&
    when - started <= 60_000 &&
    when - observed <= dayMs &&
    authorized() === true
  );
}

function remove(fixture, item, approved, attempt) {
  const { journal, client, current } = fixture;
  const { state } = journal;
  const save = (event) =>
    journal.save({ ...state, event, at: new Date().toISOString() });
  const args = ["container", "rm", item.id];
  state.pending = { reviewed: true, step: "remove-" + item.role, args };
  save("intent");
  try {
    assert.deepEqual(inspect(client, state), current);
    const checkTarget = () =>
      assert.deepEqual(
        container(client.docker, item.id, state.run, current.images),
        item,
      );
    checkTarget();
    client.guard();
    // A short-lived container can restart and exit during the engine checks.
    checkTarget();
    assert(approved(), "Approval expired");
    attempt.dispatched = true;
    const reply = client.docker(args).toString().trim();
    assert.deepEqual(inspect(client, state), without(current, item.id));
    assert.equal(reply, item.id, "Unexpected removal response");
  } catch (error) {
    if (!attempt.dispatched) state.pending = null;
    save("held");
    throw error;
  }
  state.inventory = without(state.inventory, item.id);
  state.pending = null;
  save("verified");
  return "removed";
}

function selection(plan, targets) {
  const rows = plan.entries.filter(
    (row) =>
      row.decision === "candidate" &&
      row.action === "remove" &&
      ((row.resource === "container" && row.containerIdentity) ||
        (row.resource === "image" &&
          row.imageIdentity &&
          targets.length === 1)) &&
      targets.includes(row.target),
  );
  assert(rows.length, "No reviewed targets");
  assert.deepEqual(
    rows.map((row) => row.target),
    targets,
    "Invalid selection",
  );
  return rows;
}

export function batch(plan, targets, visit, authorized) {
  const rows = selection(plan, targets);
  const observed = Date.parse(plan.observedAt);
  let stopped = false;
  return {
    next(target) {
      const row = rows.shift();
      assert(row && row.target === target, "Unexpected target");
      if (stopped) return { target, status: "held" };
      const attempt = { dispatched: false };
      try {
        const status = visit((fixture) => {
          const approved = () =>
            plan.fixtureOffset === fixture.plan.fixtureOffset &&
            fresh(fixture, observed, authorized);
          const entry = fixture.plan.entries.find((r) => r.target === target);
          if (!isDeepStrictEqual(entry, row) || !approved()) return "held";
          if (row.resource === "image")
            return removeImage(fixture, row, approved, attempt);
          const item = fixture.current.containers.find((c) => c.id === target);
          return remove(fixture, item, approved, attempt);
        });
        return { target, status };
      } catch {
        stopped = true;
        const uncertain = attempt.dispatched || attempt.partial;
        return {
          target,
          status: uncertain ? "unverified" : "held",
          ...(attempt.detail ? { detail: attempt.detail } : {}),
        };
      }
    },
  };
}
