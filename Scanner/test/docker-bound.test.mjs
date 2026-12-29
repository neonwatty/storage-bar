import assert from "node:assert/strict";
import { test } from "node:test";
import { Buffer } from "node:buffer";
import { randomUUID } from "node:crypto";
import process from "node:process";
import { readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fixture } from "./docker-fixture-engine.mjs";
import { bind, provider } from "../scripts/docker-fixtures/bound.mjs";
import { pilotBridge } from "../dist/maintenance/pilot-bridge.js";
import { dayMs } from "../dist/maintenance/model.js";

function setup(t) {
  const engine = fixture(t);
  engine.run("preflight");
  engine.run("setup");
  return engine;
}

function review(engine, offset) {
  const pin = "storagebar-cache-batches-v1 fixture\n";
  writeFileSync(join(engine.dir, "cache-batches.pin"), pin, { mode: 0o600 });
  const pair = bind(engine.dir, offset, engine.connect);
  const backend = provider(pair, engine.connect);
  const dispatch = pilotBridge(
    engine.dir,
    pin,
    process.ppid,
    undefined,
    undefined,
    undefined,
    backend,
  );
  const requestID = randomUUID();
  const { report, requestID: reply } = JSON.parse(
    dispatch(JSON.stringify({ operation: "scan", requestID })),
  );
  assert.equal(reply, requestID);
  return JSON.parse(Buffer.from(report, "base64"));
}

test("a bound worker scans current stops and replays seven days with no effects", (t) => {
  for (const days of [0, 7]) {
    const engine = setup(t);
    const initial = engine.effects.length;
    const before = Date.now() + days * dayMs;
    const plan = review(engine, days * dayMs);
    assert(
      Date.parse(plan.observedAt) >= before &&
        Date.parse(plan.observedAt) <= Date.now() + days * dayMs,
    );
    const files = readdirSync(engine.dir).filter((x) =>
      x.startsWith("observation-"),
    );
    assert.equal(files.length, 1);
    assert.deepEqual(
      JSON.parse(readFileSync(join(engine.dir, files[0]))),
      plan,
    );
    assert.equal(plan.entries.length, 3);
    for (const item of engine.containers) {
      const row = plan.entries.find((r) => r.target === item.Id);
      assert.equal(row.containerName, item.Name);
      assert.equal(row.finishedAt, item.State.FinishedAt);
      assert.equal(row.decision, days ? "candidate" : "hold");
    }
    assert.equal(
      plan.entries.find((r) => r.resource === "image").decision,
      "hold",
    );
    assert.equal(engine.effects.length, initial);
  }
});

test("missing clock, foreign binding, endpoint changes and unfamiliar resources stop reads", (t) => {
  const engine = setup(t);
  const binding = bind(engine.dir, 0, engine.connect);
  const count = engine.effects.length;
  const scan = (fields) =>
    provider({ ...binding, ...fields }, engine.connect).inventory();
  assert.throws(() => scan({ offset: undefined }), /test clock/);
  assert.throws(() => scan({ offset: -1 }), /test clock/);
  assert.throws(() => scan({ offset: 7 * dayMs }), /Foreign run/);
  assert.throws(() => scan({ run: randomUUID() }), /Foreign run/);
  assert.throws(() => scan({ dir: setup(t).dir }), /Foreign run/);
  assert.throws(
    () => provider(binding, engine.connect).prepare(),
    /Missing claim/,
  );
  const endpoint = engine.host.endpoint;
  engine.host.endpoint = "unix:///unexpected.socket";
  assert.throws(() => scan({}), /baseline/);
  engine.host.endpoint = endpoint;
  engine.containers.push({ Id: "e".repeat(64) });
  assert.throws(() => scan({}), /Unexpected Docker resource/);
  assert.equal(engine.effects.length, count);
});

test("a wire request cannot change clocks or dispatch using a foreign registration", (t) => {
  const engine = setup(t);
  const pair = bind(engine.dir, 0, engine.connect);
  const count = engine.effects.length;
  const pin = "storagebar-cache-batches-v1 fixture\n";
  writeFileSync(join(engine.dir, "cache-batches.pin"), pin, { mode: 0o600 });
  const scan = (registration, extra = {}) =>
    pilotBridge(
      engine.dir,
      registration,
      process.ppid,
      undefined,
      undefined,
      undefined,
      provider(pair, engine.connect),
    )(JSON.stringify({ requestID: randomUUID(), operation: "scan", ...extra }));
  assert.throws(() => scan(pin, { offset: 7 * dayMs }), /unavailable/);
  assert.throws(() => scan(pin.replace("fixture", "other")), /unavailable/);
  assert.equal(engine.effects.length, count);
  assert(!readdirSync(engine.dir).some((x) => x.startsWith("observation-")));
});

test("a container arriving during scanner inventory is never inspected", (t) => {
  const engine = setup(t);
  const pair = bind(engine.dir, 0, engine.connect);
  const foreign = "e".repeat(64);
  const calls = [];
  const initial = engine.effects.length;
  engine.onRead = (args) => {
    calls.push(args);
    if (args[0] === "context" && args[1] === "inspect")
      engine.containers.push({ Id: foreign });
  };
  assert.throws(() => provider(pair, engine.connect).inventory());
  assert(engine.containers.some((item) => item.Id === foreign));
  assert(!calls.some((args) => args.includes(foreign)));
  assert.equal(engine.effects.length, initial);
  assert(!readdirSync(engine.dir).some((x) => x.startsWith("observation-")));
});

test("a partial inspection does not replace the first completed setup after recovery", (t) => {
  const engine = fixture(t);
  engine.run("preflight");
  engine.onEffect = ([group, command]) => {
    if (group === "container" && command === "start") {
      throw new Error("Lost start response");
    }
  };
  assert.throws(() => engine.run("setup"), /Lost start response/);
  engine.onEffect = undefined;
  engine.run("recover");
  const partial = engine.run("inspect");
  assert.equal(partial.inventory.containers.length, 1);
  assert.throws(() => bind(engine.dir, 0, engine.connect));
  engine.run("resume");
  const count = engine.effects.length;
  const plan = review(engine, 0);
  assert.deepEqual(
    plan.entries
      .filter((row) => row.resource === "container")
      .map((row) => row.target)
      .sort(),
    engine.containers.map((item) => item.Id).sort(),
  );
  assert.equal(engine.effects.length, count);
});
