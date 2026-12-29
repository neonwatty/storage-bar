import assert from "node:assert/strict";
import { Buffer } from "node:buffer";
import { randomUUID } from "node:crypto";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import process from "node:process";
import { test } from "node:test";
import { manifest } from "../dist/maintenance/cleanup.js";
import { completeHistory } from "../dist/maintenance/history-archive.js";
import { dayMs } from "../dist/maintenance/model.js";
import { pilotBridge } from "../dist/maintenance/pilot-bridge.js";
import { bind, provider } from "../scripts/docker-fixtures/bound.mjs";
import { hash } from "../scripts/docker-fixtures/host.mjs";
import { withJournal } from "../scripts/docker-fixtures/store.mjs";
import { fixture } from "./docker-fixture-engine.mjs";

function paired(t, offset = 7 * dayMs) {
  const engine = fixture(t);
  engine.run("preflight");
  engine.run("setup");
  const binding = bind(engine.dir, offset, engine.connect);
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
  const scan = () => {
    const request = { operation: "scan", requestID: randomUUID() };
    const { token, report } = JSON.parse(bridge(JSON.stringify(request)));
    return { token, plan: JSON.parse(Buffer.from(report, "base64")) };
  };
  const { plan, token } = scan();
  const ids = engine.containers.map((item) => item.Id);
  function approve(targets = ids, writeClaim = true) {
    const id = randomUUID();
    const used = join(engine.dir, "cache-batch-" + id + ".used");
    let claimed = false;
    const perform = (index) => {
      const line = JSON.stringify({
        operation: "perform",
        requestID: randomUUID(),
        token,
        targets,
        id,
        index,
      });
      if (index === 0 && writeClaim && !claimed) {
        writeFileSync(used, hash(line), { mode: 0o600, flag: "wx" });
        claimed = true;
      }
      const result = JSON.parse(bridge(line));
      assert.equal(result.target, targets[index]);
      return result.status;
    };
    return { perform, used };
  }
  engine.effects.length = 0;
  return { engine, ids, approve, plan, binding, scan };
}

test("a signed review proves each exact container and verifies both removals separately", (t) => {
  const { engine, ids, approve, plan, binding, scan } = paired(t);
  for (const item of engine.containers) {
    const row = plan.entries.find((entry) => entry.target === item.Id);
    assert.equal(row.finishedAt, item.State.FinishedAt);
    assert.deepEqual(row.containerIdentity, {
      name: item.Name,
      image: item.Image,
      engineId: engine.host.expected.engineId,
      run: binding.run,
      fingerprint: binding.fingerprint,
    });
  }
  assert(completeHistory(plan));
  const { perform } = approve();
  assert.equal(perform(0), "removed");
  assert.equal(engine.containers.length, 1);
  assert.equal(perform(1), "removed");
  assert.deepEqual(
    engine.effects,
    ids.map((id) => ["container", "rm", id]),
  );
  assert.deepEqual(engine.containers, []);
  assert.equal(engine.images.length, 1);
  const events = engine.events().slice(-4);
  assert.deepEqual(
    events.map((e) => e.event),
    ["intent", "verified", "intent", "verified"],
  );
  assert.deepEqual(
    events.map((e) => e.inventory.containers.length),
    [2, 1, 1, 0],
  );
  const after = scan().plan;
  assert.equal(after.entries.length, 1);
  assert.equal(completeHistory(after).objects[0].state, "unreferenced");
  assert.equal(engine.run("teardown").phase, "closed");
});

test("a verified restart holds that ID across scans while its unchanged sibling can go", (t) => {
  const { engine, ids, approve, scan, binding } = paired(t);
  const [first, second] = ids;
  const older = engine.containers[0].State.FinishedAt;
  engine.nextStamp = () => older.replace(/1Z$/, "2Z");
  engine.run("restart");
  const { perform } = approve();
  assert.equal(perform(0), "held");
  assert.equal(perform(1), "removed");
  assert.deepEqual(engine.effects, [
    ["container", "start", "--attach", first],
    ["container", "rm", second],
  ]);
  const row = scan().plan.entries.find((e) => e.target === first);
  assert.equal(row.decision, "hold");
  assert.equal(row.containerIdentity, undefined);
  assert.notEqual(row.finishedAt, older);
  assert.equal(Date.parse(row.finishedAt), Date.parse(older));
  const fresh = provider(binding, engine.connect).inventory();
  assert(completeHistory(fresh));
  assert.deepEqual(
    fresh.entries.find((e) => e.target === first),
    row,
  );
  assert.equal(engine.run("teardown").phase, "closed");
});

test("only an ordered subset is accepted, the request cannot be replayed", (t) => {
  const { engine, ids, approve, scan } = paired(t);
  const { perform } = approve([ids[1]]);
  assert.equal(perform(0), "removed");
  assert.equal(scan().plan.entries[0].target, ids[0]);
  assert.throws(() => perform(0), /unavailable/);
  assert.deepEqual(engine.effects, [["container", "rm", ids[1]]]);
});

test("missing claim, fresh stops, image, partial, unknown, duplicate or reversed IDs cannot dispatch", (t) => {
  for (const change of [
    (f) => f.approve(f.ids, false),
    (f) => f.approve([f.engine.images[0].Id]),
    (f) => f.approve([f.ids[0].slice(0, 12)]),
    (f) => f.approve([f.ids[0], "f".repeat(64)]),
    (f) => f.approve([f.ids[0], f.ids[0]]),
    (f) => f.approve(f.ids.toReversed()),
  ]) {
    const f = paired(t);
    assert.throws(() => change(f).perform(0), /unavailable/);
    assert.deepEqual(f.engine.effects, []);
  }
  const f = paired(t, 0);
  assert.throws(() => f.approve().perform(0), /unavailable/);
  assert.deepEqual(f.engine.effects, []);
});

test("ownership, mounts, restart policy, running, missing ID, replacement and engine drift hold", (t) => {
  for (const change of [
    (e) => delete e.containers[0].Config.Labels["maintenance.disposable"],
    (e) => (e.containers[0].Mounts = [{ Type: "volume" }]),
    (e) => (e.containers[0].HostConfig.RestartPolicy.Name = "always"),
    (e) => (e.containers[0].State.Running = true),
    (e) => (e.containers[0].State.FinishedAt = e.nextStamp()),
    (e) => e.containers.shift(),
    (e) => (e.containers[0].Id = "f".repeat(64)),
    (e) => (e.host.expected.engineId = "other-engine"),
    (e) => (e.host.endpoint = "unix:///wrong-engine.socket"),
  ]) {
    const { engine, approve } = paired(t);
    change(engine);
    assert.equal(approve().perform(0), "held");
    assert.deepEqual(engine.effects, []);
  }
});

test("a revoked claim, new mount or new stop after durable intent blocks the last step", (t) => {
  for (const change of [
    (_, used) => writeFileSync(used, "revoked"),
    (e) => (e.containers[0].Mounts = [{ Type: "volume" }]),
    (e) => (e.containers[0].State.FinishedAt = e.nextStamp()),
  ]) {
    const { engine, approve } = paired(t);
    const { perform, used } = approve();
    engine.onGuard = () => {
      if (engine.events().at(-1).pending?.reviewed) change(engine, used);
    };
    assert.equal(perform(0), "held");
    assert.deepEqual(engine.effects, []);
    assert.equal(engine.events().at(-1).pending, null);
  }
});

test("a new exit during the final engine guard holds the reviewed container", (t) => {
  const { engine, approve } = paired(t);
  const [item] = engine.containers;
  const reviewed = item.State.FinishedAt;
  let guards = 0;
  engine.onGuard = () => {
    if (!engine.events().at(-1).pending?.reviewed) return;
    // Two guards bracket inventory. During the last guard /bin/true runs and exits again.
    if (++guards === 3) item.State.FinishedAt = engine.nextStamp();
  };
  const result = approve().perform(0);
  assert.notEqual(item.State.FinishedAt, reviewed);
  assert.equal(result, "held");
  assert.deepEqual(engine.effects, []);
  assert.equal(engine.containers[0], item);
  assert.equal(engine.events().at(-1).pending, null);
});

test("stale or future reports and a late recheck cannot authorize removal", (t) => {
  for (const delta of [dayMs + 100, -1000, 0]) {
    const { engine, approve } = paired(t);
    const now = Date.now();
    const clock = t.mock.method(Date, "now", () => now + delta);
    if (!delta)
      engine.onGuard = () => {
        if (engine.events().at(-1).pending?.reviewed)
          clock.mock.mockImplementation(() => now + 60_001);
      };
    assert.equal(approve().perform(0), "held");
    assert.deepEqual(engine.effects, []);
    clock.mock.restore();
  }
});

test("a response loss or engine drift cannot claim success or dispatch again, recovery only inspects", (t) => {
  for (const fail of [
    () => {
      throw new Error("response lost");
    },
    (e) => (e.host.socket = "changed"),
  ]) {
    const { engine, ids, approve, scan } = paired(t);
    const original = engine.host.socket;
    engine.onEffect = () => fail(engine);
    const { perform } = approve();
    assert.equal(perform(0), "unverified");
    assert.equal(perform(1), "held");
    assert.equal(engine.events().at(-1).pending.reviewed, true);
    engine.host.socket = original;
    assert.throws(() => engine.run("resume"), /Reconcile/);
    assert.throws(() => engine.run("teardown"), /Reconcile/);
    assert.equal(engine.run("recover").inventory.containers.length, 1);
    assert.throws(() => engine.run("resume"), /Nothing pending/);
    assert.equal(scan().plan.entries[0].target, ids[1]);
    assert.deepEqual(engine.effects, [["container", "rm", ids[0]]]);
  }
});

test("a plausible success without absence stays unverified", (t) => {
  const { engine, approve } = paired(t);
  const original = engine.containers;
  engine.onEffect = () => (engine.containers = original);
  const { perform } = approve();
  assert.equal(perform(0), "unverified");
  assert.equal(perform(1), "held");
  assert.equal(engine.run("recover").inventory.containers.length, 2);
  assert.equal(engine.effects.length, 1);
});

test("a forged manifest subset does not become authorized by a new checksum", (t) => {
  const { engine, approve } = paired(t);
  engine.containers.pop();
  withJournal(engine.dir, false, ({ state, save }) => {
    state.inventory.containers.pop();
    save(state);
  });
  assert.equal(approve().perform(0), "held");
  assert.deepEqual(engine.effects, []);
});

test("the ordinary scanner cannot apply private container rows, and raw history still requires exact IDs", (t) => {
  const { engine, plan } = paired(t);
  assert.throws(
    () => manifest(plan, Date.parse(plan.observedAt)),
    /No eligible generated output/,
  );
  plan.entries[0].target = plan.entries[0].target.slice(0, 12);
  assert.equal(completeHistory(plan), undefined);
  assert.deepEqual(engine.effects, []);
});

test("drift before a second attempt preserves the first verified result", (t) => {
  const { engine, ids, approve } = paired(t);
  const { perform } = approve();
  assert.equal(perform(0), "removed");
  engine.host.expected.engineId = "changed-engine";
  assert.equal(perform(1), "held");
  assert.equal(engine.events().at(-1).event, "verified");
  assert.deepEqual(engine.effects, [["container", "rm", ids[0]]]);
  assert.deepEqual(
    engine.containers.map((c) => c.Id),
    [ids[1]],
  );
});
