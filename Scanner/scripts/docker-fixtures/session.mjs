import { isDeepStrictEqual } from "node:util";
import { randomUUID } from "node:crypto";
import { strict as assert } from "node:assert";
import { inspect, empty, compareScanner } from "./inspect.mjs";
import { validateImageIntent, verifyImageChange } from "./bound-image.mjs";
import {
  sequences,
  plan,
  teardown,
  layerArchive,
  verifyEffect,
} from "./operations.mjs";

// A digest alone carries no ownership across invocations. Only the
// uninterrupted setup/teardown call may act on its own untagged base.
// Recovery may observe absence or a verified run tag, but cannot adopt a
// bare public image, even when the previous ID and checksums match.
function requireOwnership(inventory) {
  assert(
    inventory.images.every((image) => image.sibling || image.tags.length > 0),
    "Unproven pull ownership across invocations",
  );
}

function observe(client, state) {
  const current = inspect(client, state);
  assert.deepEqual(
    current,
    state.inventory,
    "Fixture inventory or ownership changed",
  );
  return current;
}

export function next(state) {
  return state.phase === "teardown"
    ? teardown(state.inventory)
    : state.remaining[0];
}

function complete(client, state, save, output) {
  const { run, pending, inventory } = state;
  // A reviewed removal may be reconciled by inspection only. It must never
  // enter the fixture tool's resumable setup or teardown sequence.
  if (pending.step === "remove-image") {
    assert(
      !next(state) && output === undefined,
      "Invalid interrupted image removal",
    );
    validateImageIntent(state);
    const after = inspect(client, state);
    requireOwnership(after);
    const same = isDeepStrictEqual(after, inventory);
    if (!same) verifyImageChange(client, state, after);
    state.inventory = after;
    state.pending = null;
    save(same ? "unchanged" : "reconciled");
    return;
  }
  if (pending.reviewed === true)
    assert(
      ["setup", "restart"].includes(state.phase) &&
        !next(state) &&
        /^remove-(first|second)$/.test(pending.step),
      "Invalid interrupted removal",
    );
  else assert.equal(pending.step, next(state), "Invalid interrupted step");
  assert.deepEqual(
    pending.args,
    plan(pending.step, run, inventory),
    "Intent changed",
  );
  const after = inspect(client, state, pending.step);
  if (output === undefined) requireOwnership(after);
  if (
    output === undefined &&
    pending.returnedId === undefined &&
    isDeepStrictEqual(after, inventory)
  ) {
    state.pending = null;
    save("unchanged");
    return;
  }
  // A public digest has no run-specific marker. Even an exact match may
  // have been downloaded by someone else after a failed dispatch.
  if (pending.step === "pull")
    assert(pending.pullCompleted === true, "Unproven pull ownership");
  verifyEffect(
    pending.step,
    run,
    inventory,
    after,
    pending.returnedId ?? output,
  );
  state.remaining.shift();
  state.inventory = after;
  state.pending = null;
  save(output === undefined ? "reconciled" : "verified");
}

function mutate(client, state, save, interrupt) {
  const step = next(state);
  const { run, inventory } = state;
  const args = plan(step, run, inventory);
  let input;
  if (step === "import") {
    const image = observe(client, state).images[0];
    const archive = client.docker(["image", "save", image.id]);
    input = layerArchive(archive, image.layers[0]);
  }
  state.pending = { step, args };
  save("intent");
  try {
    observe(client, state);
  } catch (error) {
    state.pending = null;
    throw error;
  }
  const output = client.docker(args, input).toString().trim();
  if (interrupt && step === "create-first")
    throw new Error("Interrupted after create");
  if (step === "pull") {
    assert(!/up to date/i.test(output), "Image appeared before pull");
    state.pending.pullCompleted = true;
    save("response");
  }
  if (step === "import" || step.startsWith("create-")) {
    state.pending.returnedId = output;
    save("response");
  }
  complete(client, state, save, output);
}

function selectPhase(state, action) {
  if (action === "resume") {
    assert(next(state), "Nothing pending to resume");
    return;
  }
  if (action === "teardown") {
    assert(state.phase !== "closed", "Teardown already complete");
    state.remaining = [];
  } else {
    assert(!next(state), "Unfinished fixture sequence");
    if (action === "reference" || action === "restart") {
      const expected = action === "reference" ? "controls" : "setup";
      assert.equal(state.phase, expected, "Requires a fresh " + expected);
      assert.equal(
        state.observedPhase,
        expected,
        "Complete verification with inspect",
      );
      assert(state.scan, "Missing baseline scan");
    } else
      assert(
        ["setup", "controls", "images"].includes(action) &&
          state.phase === "preflight",
        "Use a new private run",
      );
    state.remaining = [...sequences[action]];
  }
  state.phase = action;
}

export function session(client, dir, journal, action) {
  const state = journal.state ?? {
    run: "storagebar-" + randomUUID(),
    dir,
    pins: client.pins,
    inventory: empty,
    phase: "unverified",
    remaining: [],
    pending: null,
  };
  assert.match(state.run, /^storagebar-[a-f0-9-]{36}$/, "Invalid run identity");
  const save = (event, reason) =>
    journal.save({ ...state, event, reason, at: new Date().toISOString() });
  try {
    if (action === "recover") {
      assert(state.pending, "No unresolved operation");
      complete(client, state, save);
      return state;
    }
    assert(!state.pending, "Reconcile the journal before continuing");
    if (action === "verify-empty") {
      assert.deepEqual(inspect(client, state), empty, "Engine is not empty");
      state.inventory = empty;
      state.remaining = [];
      state.phase = "teardown";
    }
    requireOwnership(state.inventory);
    observe(client, state);
    if (action === "preflight") {
      assert(!journal.state, "Existing run");
      state.phase = "preflight";
      save("empty");
      return state;
    }
    if (!["inspect", "verify-empty"].includes(action)) {
      selectPhase(state, action === "interrupt" ? "setup" : action);
      save("begin");
      while (next(state)) mutate(client, state, save, action === "interrupt");
    }
    const inventory = observe(client, state);
    const scan = compareScanner(client, inventory, state.scan?.history);
    observe(client, state);
    state.scan = scan;
    if (!next(state)) state.observedPhase = state.phase;
    if (state.phase === "teardown") {
      assert.deepEqual(inventory, empty, "Teardown incomplete");
      state.phase = "closed";
    }
    save("observed");
    return state;
  } catch (error) {
    save("held", error.message.split("\n")[0]);
    throw error;
  }
}
