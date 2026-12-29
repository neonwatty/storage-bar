import assert from "node:assert/strict";
import { Buffer } from "node:buffer";
import { randomUUID } from "node:crypto";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import process from "node:process";
import { dayMs } from "../dist/maintenance/model.js";
import { pilotBridge } from "../dist/maintenance/pilot-bridge.js";
import { bind, observe, provider } from "../scripts/docker-fixtures/bound.mjs";
import { hash } from "../scripts/docker-fixtures/host.mjs";
import { fixture } from "./docker-fixture-engine.mjs";

function session(engine, binding) {
  const pin = "storagebar-cache-batches-v1 fixture\n";
  writeFileSync(join(engine.dir, "cache-batches.pin"), pin, { mode: 0o600 });
  const bridge = pilotBridge(
    engine.dir,
    pin,
    process.ppid,
    undefined,
    undefined,
    undefined,
    provider(binding, engine.connect),
  );
  const call = (request) => JSON.parse(bridge(request));
  let token;
  function scan(extra = {}) {
    const result = call(
      JSON.stringify({ operation: "scan", requestID: randomUUID(), ...extra }),
    );
    token = result.token;
    return JSON.parse(Buffer.from(result.report, "base64"));
  }
  function approve(...targets) {
    const id = randomUUID();
    const used = join(engine.dir, "cache-batch-" + id + ".used");
    const request = JSON.stringify({
      operation: "perform",
      requestID: randomUUID(),
      token,
      id,
      targets,
      index: 0,
    });
    writeFileSync(used, hash(request), { mode: 0o600, flag: "wx" });
    return { used, perform: () => call(request) };
  }
  return { scan, approve };
}

export function pair(t, phase = "images") {
  const clock = { wall: Date.parse("2026-06-01T17:00:00.000Z") };
  t.mock.method(Date, "now", () => clock.wall);
  const engine = fixture(t);
  engine.run("preflight");
  engine.run(phase);
  const binding = bind(engine.dir, 0, engine.connect, true);
  const { scan, approve } = session(engine, binding);
  engine.effects.length = 0;
  const advance = (offset) => observe(engine.dir, offset, engine.connect);
  const tick = (delta = 1) => {
    clock.wall += delta;
  };
  const [base, sibling] = engine.images.map((item) => item.Id);
  const entry = (plan, id = base) => plan.entries.find((e) => e.target === id);
  const fresh = () => {
    tick();
    return scan();
  };
  return {
    engine,
    binding,
    base,
    sibling,
    advance,
    tick,
    entry,
    fresh,
    scan,
    approve,
  };
}

export function age(fixture, offset = 0) {
  const { advance, entry, base, sibling } = fixture;
  for (let day = 1; day < 30; day++) {
    const report = advance(offset + day * dayMs);
    for (const id of [base, sibling].filter(Boolean)) {
      assert.equal(entry(report, id).decision, "hold");
      assert.equal(entry(report, id).imageIdentity, undefined);
    }
  }
  return advance(offset + 30 * dayMs);
}

export function ready(t, phase = "images") {
  const f = pair(t, phase);
  f.scan();
  age(f);
  const plan = f.fresh();
  f.tick();
  return { ...f, plan };
}
