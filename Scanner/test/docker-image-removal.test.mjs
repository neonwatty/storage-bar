import assert from "node:assert/strict";
import { test } from "node:test";
import { writeFileSync } from "node:fs";
import { manifest } from "../dist/maintenance/cleanup.js";
import { ready } from "./docker-image-pair.mjs";

const rm = (key) => ["image", "rm", "--no-prune", key];
const copy = (obj) => globalThis.structuredClone(obj);

test("the one-image claim binds every tag, digest and layer while a sibling survives", (t) => {
  const { engine, plan, approve, entry, base, sibling, binding, fresh } =
    ready(t);
  const [image, survivor] = copy(engine.images);
  const row = entry(plan);
  assert.deepEqual(row.imageIdentity, {
    engineId: engine.host.expected.engineId,
    run: binding.run,
    fingerprint: binding.fingerprint,
    tags: image.RepoTags.toSorted(),
    digests: image.RepoDigests,
    layers: image.RootFS.Layers,
    references: [],
    since: plan.dockerHistory.objects.find((r) => r.id === base).since,
  });
  assert.equal(row.estimatedBytes, null);
  assert.equal(row.target, base);
  assert.deepEqual(image.RootFS.Layers, survivor.RootFS.Layers);
  assert.throws(
    () => manifest(plan, Date.parse(plan.observedAt)),
    /No eligible generated output/,
  );
  const { perform } = approve(base);
  const result = perform();
  assert.equal(result.status, "removed");
  assert.equal(result.detail, undefined);
  assert.deepEqual(engine.effects, [
    ...image.RepoTags.toSorted().map(rm),
    rm(base),
  ]);
  assert.deepEqual(engine.images, [survivor]);
  const records = engine.events().slice(-6);
  assert.deepEqual(
    records.map((e) => e.event),
    ["intent", "verified", "intent", "verified", "intent", "verified"],
  );
  for (const record of records.filter((e) => e.event === "intent")) {
    assert.deepEqual(record.pending.imageIdentity, row.imageIdentity);
    assert.equal(record.pending.target, base);
  }
  const scan = fresh();
  assert.equal(entry(scan), undefined);
  assert.equal(entry(scan, sibling).action, "remove");
  assert.throws(perform, /unavailable/);
  assert.equal(engine.effects.length, 3);
});

test("a final tag may retire the pull; the absent ID must never be dispatched again", (t) => {
  const { engine, base, approve } = ready(t);
  const [image, sibling] = engine.images;
  const effects = image.RepoTags.toSorted().map(rm);
  engine.onEffect = () => {
    if (!image.RepoTags.length) engine.images = [sibling];
  };
  assert.equal(approve(base).perform().status, "removed");
  assert.deepEqual(engine.effects, effects);
  assert.deepEqual(engine.images, [sibling]);
});

test("a plain stopped container holds its parent but never blocks an unrelated verified sibling", (t) => {
  const { engine, plan, approve, base, sibling, entry } = ready(t, "controls");
  const original = copy(engine.containers);
  const parent = copy(engine.images[0]);
  assert.equal(entry(plan, base).decision, "hold");
  assert.equal(entry(plan, base).imageIdentity, undefined);
  assert.equal(entry(plan, sibling).decision, "candidate");
  assert.equal(approve(sibling).perform().status, "removed");
  assert.deepEqual(engine.effects, [rm(sibling)]);
  assert.deepEqual(engine.images, [parent]);
  assert.deepEqual(engine.containers, original);
});

test("multi-image, partial-ID, duplicate and held selections cannot dispatch", (t) => {
  for (const [phase, selection] of [
    ["images", (a, b) => [a, b]],
    ["images", (a) => [a.slice(0, 20)]],
    ["images", (a) => [a, a]],
    ["controls", (a) => [a]],
  ]) {
    const { engine, base, sibling, approve } = ready(t, phase);
    assert.throws(approve(...selection(base, sibling)).perform, /unavailable/);
    assert.deepEqual(engine.effects, []);
  }
});

test("a stopped reference, changed tag, digest, ID, layer or engine invalidates review", (t) => {
  for (const change of [
    (e) =>
      e.containers.push({
        Id: "e".repeat(64),
        Image: e.images[0].Id,
        State: { Status: "exited" },
      }),
    (e) => e.images[0].RepoTags.pop(),
    (e) => e.images[0].RepoTags.push("other:latest"),
    (e) =>
      e.images[0].RepoDigests.push(
        e.images[0].RepoTags[0].split(":")[0] + "@" + e.images[0].Id,
      ),
    (e) => (e.images[0].Id = "sha256:" + "d".repeat(64)),
    (e) => e.images.shift(),
    (e) =>
      e.images.forEach(
        (image) => (image.RootFS.Layers = ["sha256:" + "d".repeat(64)]),
      ),
    (e) => (e.host.expected.engineId = "different-engine"),
    (e) => (e.host.endpoint = "unix:///new.socket"),
  ]) {
    const { engine, base, approve } = ready(t);
    const { perform } = approve(base);
    change(engine);
    assert.equal(perform().status, "held");
    assert.deepEqual(engine.effects, []);
  }
});

test("a final tag inspection, revoked claim or new reference after intent prevents dispatch", (t) => {
  for (const change of [
    (e) => e.images[0].RepoTags.pop(),
    (_, used) => writeFileSync(used, "revoked"),
    (e) => e.containers.push({ Id: "f".repeat(64), Image: e.images[0].Id }),
  ]) {
    const { engine, base, approve } = ready(t);
    const { perform, used } = approve(base);
    engine.onRead = ([group, action, key]) => {
      if (group === "image" && action === "inspect" && key.endsWith(":alias"))
        change(engine, used);
    };
    assert.equal(perform().status, "held");
    assert.deepEqual(engine.effects, []);
    assert.equal(engine.events().at(-1).pending, null);
  }
});

test("a force-required refusal is held only after verifying no change", (t) => {
  const { engine, base, approve } = ready(t);
  const original = copy(engine.images);
  engine.onDispatch = () => {
    throw Object.assign(new Error("conflict"), {
      code: "IMAGE_REQUIRES_FORCE",
    });
  };
  const { status, detail } = approve(base).perform();
  assert.equal(status, "held");
  assert.equal(detail, "requiresForce");
  assert.deepEqual(engine.effects, [rm(original[0].RepoTags.toSorted()[0])]);
  assert.deepEqual(engine.images, original);
  assert.equal(engine.events().at(-1).pending, null);
});

test("a revoked second dispatch preserves the first verified untag as a partial receipt", (t) => {
  const { engine, base, approve } = ready(t);
  const { perform, used } = approve(base);
  const [alias, tag] = engine.images[0].RepoTags.toSorted();
  engine.onEffect = () => writeFileSync(used, "revoked");
  const result = perform();
  assert.equal(result.status, "unverified");
  assert.equal(result.detail, "partialImage");
  assert.deepEqual(engine.effects, [rm(alias)]);
  assert.deepEqual(engine.images[0].RepoTags, [tag]);
  assert.equal(engine.events().at(-1).pending, null);
  assert.throws(perform, /unavailable/);
});

test("lost responses recover by inspection alone, never retry or adopt an untagged public pull", (t) => {
  for (const stop of [1, 2, 3]) {
    const { engine, base, approve, fresh } = ready(t);
    engine.onEffect = () => {
      if (engine.effects.length === stop) throw new Error("lost response");
    };
    assert.equal(approve(base).perform().status, "unverified");
    assert.equal(engine.events().at(-1).pending.target, base);
    assert.throws(() => engine.run("resume"), /Reconcile/);
    assert.throws(() => engine.run("teardown"), /Reconcile/);
    if (stop === 2)
      assert.throws(() => engine.run("recover"), /Unproven pull ownership/);
    else {
      const recovered = engine.run("recover");
      assert.equal(recovered.pending, null);
      assert.equal(fresh().entries.length, stop === 1 ? 2 : 1);
      assert.throws(() => engine.run("resume"), /Nothing pending/);
    }
    assert.equal(engine.effects.length, stop);
  }
});

test("a remaining ID, changed sibling or engine outage after dispatch can never verify", (t) => {
  for (const fault of ["remains", "sibling", "outage"]) {
    const { engine, sibling, approve } = ready(t);
    const original = copy(engine.images);
    engine.onEffect = () => {
      if (fault === "outage") engine.host.socket = "changed";
      else if (fault === "sibling") engine.images[0].RepoTags.pop();
      else engine.images = original;
    };
    assert.equal(approve(sibling).perform().status, "unverified");
    assert.equal(engine.effects.length, 1);
    assert.equal(engine.events().at(-1).pending.target, sibling);
  }
});

test("a real fixture transition to a stopped reference holds the approved sibling", (t) => {
  const { engine, approve, sibling } = ready(t, "controls");
  const { perform } = approve(sibling);
  engine.run("reference");
  const added = engine.containers.find((c) => c.Image === sibling);
  assert.equal(added.State.Status, "exited");
  assert.equal(perform().status, "held");
  assert.deepEqual(
    engine.effects.map((args) => args.slice(0, 2)),
    [
      ["container", "create"],
      ["container", "start"],
    ],
  );
});
