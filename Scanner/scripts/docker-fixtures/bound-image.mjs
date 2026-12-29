import assert from "node:assert/strict";
import { image, inspect } from "./inspect.mjs";

function references(inventory, id) {
  return inventory.containers.filter((c) => c.image === id).map((c) => c.id);
}

// Only the reviewed worker's test plan gains an executable row. The normal
// report remains review-only, even when the image history is complete.
export function annotateImages(plan, inventory, { run, fingerprint }) {
  const { engineId, objects } = plan.dockerHistory;
  for (const item of inventory.images) {
    const { id, tags, digests, layers } = item;
    const row = plan.entries.find(
      (e) => e.resource === "image" && e.target === id,
    );
    const sample = objects.find((r) => r.kind === "image" && r.id === id);
    const containers = references(inventory, id);
    assert.equal(
      sample.state,
      containers.length ? "referenced" : "unreferenced",
    );
    assert.equal(row.decision, sample.review ? "candidate" : "hold");
    if (!sample.review) continue;
    assert.equal(containers.length, 0);
    row.action = "remove";
    row.imageIdentity = {
      engineId,
      run,
      fingerprint,
      tags,
      digests,
      layers,
      references: containers,
      since: sample.since,
    };
  }
}

function effect(inventory, target) {
  const image = inventory.images.find((i) => i.id === target);
  assert(
    image && !references(inventory, target).length,
    "Image in use or missing",
  );
  // A run-owned import has no external tags. For a pull, untag ONLY the
  // reviewed run tags before trying the exact ID without force. A final
  // untag can itself remove the image on some stores.
  const key = image.sibling ? image.id : (image.tags[0] ?? image.id);
  return ["image", "rm", "--no-prune", key];
}

export function validateImageIntent({ pending, inventory, run, pins }) {
  const { imageIdentity: approved, target, args } = pending;
  assert(pending.reviewed === true && pending.step === "remove-image");
  assert.deepEqual(args, effect(inventory, target));
  const image = inventory.images.find((i) => i.id === target);
  assert.equal(approved.run, run);
  assert.equal(approved.engineId, pins.expected.engineId);
  assert.deepEqual(approved.references, []);
  assert.deepEqual(image.layers, approved.layers);
  assert(image.tags.every((tag) => approved.tags.includes(tag)));
  assert(image.digests.every((digest) => approved.digests.includes(digest)));
}

export function validateImageChange(state, after) {
  validateImageIntent(state);
  const { pending, inventory } = state;
  const { target, args } = pending;
  const key = args.at(-1);
  const others = (items) => items.filter((i) => i.id !== target);
  assert.deepEqual(
    after.containers,
    inventory.containers,
    "Container inventory changed",
  );
  assert.deepEqual(
    others(after.images),
    others(inventory.images),
    "Sibling image changed",
  );
  const image = inventory.images.find((i) => i.id === target);
  const remaining = after.images.find((i) => i.id === target);
  const tags = image.tags.filter((tag) => tag !== key);
  if (!remaining) {
    assert(key === target || !tags.length, "Other tags disappeared");
    const refs = new Set(
      after.images.flatMap((item) => [...item.tags, ...item.digests]),
    );
    const approved = pending.imageIdentity;
    assert(
      [...approved.tags, ...approved.digests].every((ref) => !refs.has(ref)),
      "Approved image reference remains",
    );
    return;
  }
  assert.notEqual(key, target, "Image still exists");
  // The last tag may take its own repository digest away. The pull's
  // original registry digest is independently pinned by inspect().
  const digests = tags.length ? image.digests : remaining.digests;
  assert(digests.every((digest) => image.digests.includes(digest)));
  assert.deepEqual(
    remaining,
    { ...image, tags, digests },
    "Unexpected reference effect",
  );
}

// Replay uses the recorded inventory. Live completion and recovery also
// resolve each approved name after inspecting survivors on the bound engine.
export function verifyImageChange(client, state, after) {
  validateImageChange(state, after);
  const { target, imageIdentity } = state.pending;
  if (after.images.some((item) => item.id === target)) return;
  for (const ref of [target, ...imageIdentity.tags, ...imageIdentity.digests]) {
    try {
      client.docker(["image", "inspect", ref]);
    } catch (error) {
      if (error.code === "IMAGE_NOT_FOUND") continue;
      throw error;
    }
    assert.fail("Approved image reference still resolves");
  }
  client.guard();
}

function checkContainers(client, inventory) {
  const ids = client
    .docker(["container", "ls", "--all", "--no-trunc", "--format", "{{.ID}}"])
    .toString()
    .split(/\s+/)
    .filter(Boolean)
    .sort();
  assert.deepEqual(
    ids,
    inventory.containers.map((c) => c.id),
  );
}

function recheck(client, state) {
  assert.deepEqual(inspect(client, state), state.inventory);
  const { target, args } = state.pending;
  const expected = state.inventory.images.find((item) => item.id === target);
  const checkReference = () =>
    assert.deepEqual(
      image(client.docker, target, state.run, args.at(-1)),
      expected,
      "Reference moved",
    );
  checkReference();
  checkContainers(client, state.inventory);
  client.guard();
  // The guard runs several commands. Refresh the reference set after it,
  // then resolve the exact removal key as the last read before approval.
  checkContainers(client, state.inventory);
  checkReference();
}

function dispatch(client, state, approved, attempt) {
  recheck(client, state);
  assert(approved(), "Approval expired");
  attempt.dispatched = true;
  try {
    client.docker(state.pending.args);
  } catch (error) {
    if (error.code !== "IMAGE_REQUIRES_FORCE") throw error;
    // Explicit refusal is only a hold if the complete inventory still
    // matches. A failure after any prior tag effect remains partial.
    if (attempt.partial) attempt.detail = "partialImageRequiresForce";
    assert.deepEqual(inspect(client, state), state.inventory);
    if (!attempt.partial) attempt.detail = "requiresForce";
    attempt.dispatched = false;
    throw error;
  }
  const after = inspect(client, state);
  verifyImageChange(client, state, after);
  return after;
}

export function removeImage(
  { journal, client },
  { target, imageIdentity },
  approved,
  attempt,
) {
  const { state } = journal;
  const save = (event, detail) =>
    journal.save({ ...state, event, detail, at: new Date().toISOString() });
  while (state.inventory.images.some((i) => i.id === target)) {
    const args = effect(state.inventory, target);
    state.pending = {
      reviewed: true,
      step: "remove-image",
      target,
      args,
      imageIdentity,
    };
    validateImageIntent(state);
    save("intent");
    attempt.dispatched = false;
    try {
      state.inventory = dispatch(client, state, approved, attempt);
    } catch (error) {
      if (!attempt.dispatched) state.pending = null;
      save("held", attempt.detail);
      throw error;
    }
    state.pending = null;
    save("verified");
    if (state.inventory.images.some((i) => i.id === target)) {
      attempt.partial = true;
      attempt.detail = "partialImage";
    }
  }
  delete attempt.detail;
  return "removed";
}
