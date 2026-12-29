import assert from "node:assert/strict";
import { test } from "node:test";
import { next } from "../scripts/docker-fixtures/session.mjs";
import { fixture } from "./docker-fixture-engine.mjs";

test("another run's public pull cannot be adopted after failed dispatch", (t) => {
  const a = fixture(t);
  const b = fixture(t);
  a.run("preflight");
  a.onDispatch = () => {
    throw new Error("never dispatched");
  };
  assert.throws(() => a.run("setup"), /never dispatched/);
  b.run("preflight");
  b.onEffect = () => {
    throw new Error("lost response");
  };
  assert.throws(() => b.run("setup"), /lost response/);
  a.images = b.images;
  const count = a.effects.length;
  assert.throws(() => a.run("recover"), /Unproven pull ownership/);
  assert.throws(() => a.run("teardown"), /Reconcile/);
  assert.equal(a.effects.length, count);
  assert.equal(a.images.length, 1);
});

test("reference needs a controls scan after the final step was recovered", (t) => {
  const engine = fixture(t);
  engine.run("preflight");
  engine.onEffect = ([, action]) => {
    if (action === "start") throw new Error("lost response");
  };
  assert.throws(() => engine.run("controls"), /lost response/);
  delete engine.onEffect;
  assert.equal(next(engine.run("recover")), undefined);
  const count = engine.effects.length;
  assert.throws(() => engine.run("reference"), /Complete verification/);
  assert.equal(engine.effects.length, count);
  const before = engine.run("inspect");
  assert.equal(
    before.scan.history.objects.find(
      (row) => row.id === before.inventory.images[1].id,
    ).state,
    "unreferenced",
  );
  assert.equal(engine.run("reference").observedPhase, "reference");
  assert.equal(engine.run("teardown").phase, "closed");
});

test("recovered teardown reports the next removal until the engine is empty", (t) => {
  const engine = fixture(t);
  engine.run("preflight");
  engine.run("setup");
  engine.onEffect = () => {
    throw new Error("lost response");
  };
  assert.throws(() => engine.run("teardown"), /lost response/);
  delete engine.onEffect;
  const partial = engine.run("recover");
  assert.match(next(partial), /^remove-/);
  assert.equal(partial.inventory.containers.length, 1);
  const closed = engine.run("resume");
  assert.equal(next(closed), undefined);
  assert.equal(closed.phase, "closed");
});

test("losing a final image removal cannot make the same public digest retryable", (t) => {
  const engine = fixture(t);
  engine.run("preflight");
  engine.run("setup");
  engine.onEffect = ([group, action, , arg]) => {
    if (group === "image" && action === "rm" && arg.startsWith("sha256:"))
      throw new Error("lost result");
  };
  assert.throws(() => engine.run("teardown"), /lost result/);
  assert.equal(engine.images.length, 0);
  const replacement = fixture(t);
  replacement.run("preflight");
  replacement.onEffect = () => {
    throw new Error("other pull");
  };
  assert.throws(() => replacement.run("setup"), /other pull/);
  engine.images = replacement.images;
  const count = engine.effects.length;
  assert.throws(() => engine.run("recover"), /Unproven pull ownership/);
  assert.throws(() => engine.run("resume"), /Reconcile/);
  assert.equal(engine.effects.length, count);
  assert.equal(engine.images.length, 1);
});
