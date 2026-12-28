import assert from "node:assert/strict";
import { Buffer } from "node:buffer";
import { spawn, spawnSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { once } from "node:events";
import { existsSync, readFileSync, realpathSync, writeFileSync } from "node:fs";
import { basename, dirname, join } from "node:path";
import process from "node:process";
import { createInterface } from "node:readline";
import { test } from "node:test";
import { fileURLToPath, URL } from "node:url";

function harness(t) {
  const script = fileURLToPath(
    new URL("./rehearsal-scanner.mjs", import.meta.url),
  );
  const worker = spawn(process.execPath, [script], {
    env: {},
    timeout: 45_000,
  });
  const closed = once(worker, "close");
  const lines = createInterface({ input: worker.stdout })[
    Symbol.asyncIterator
  ]();
  let diagnostics = "";
  worker.stderr.on("data", (chunk) => {
    diagnostics += chunk;
  });
  t.after(async () => {
    worker.stdin.end();
    const [status] = await closed;
    assert.equal(status, 0, diagnostics);
    const scratch = diagnostics.match(/^Fixture: (.+)$/m)?.[1];
    assert.ok(scratch && !existsSync(scratch));
  });
  async function send(input) {
    const request = { requestID: randomUUID(), ...input };
    worker.stdin.write(JSON.stringify(request) + "\n");
    const line = await lines.next();
    assert.ok(!line.done, diagnostics);
    const result = JSON.parse(line.value);
    assert.equal(result.requestID, request.requestID);
    return result;
  }
  async function scan() {
    const { token, report } = await send({ operation: "scan" });
    assert.ok(token);
    const plan = JSON.parse(Buffer.from(report, "base64").toString());
    const targets = plan.entries
      .filter((row) => row.approval)
      .map((row) => row.target);
    return { operation: "perform", token, id: randomUUID(), targets, index: 0 };
  }
  return { send, scan };
}

test("isolated rehearsal binds both items to one scan, approval and order", async (t) => {
  const { send, scan } = harness(t);
  const stale = await scan();
  const batch = await scan();
  const [first, second] = batch.targets;
  assert.equal(batch.targets.length, 2);
  assert.notEqual(dirname(first), dirname(second));
  const unrelated = join(dirname(first), "app.js");
  for (const patch of [
    stale,
    { token: randomUUID() },
    { index: 1 },
    { index: -1 },
    { targets: [unrelated] },
    { targets: [first, first] },
    { targets: [second, first] },
    { id: "invalid" },
    { operation: "apply" },
    { config: "untrusted" },
  ]) {
    assert.equal((await send({ ...batch, ...patch })).error, true);
    assert.ok(existsSync(first) && existsSync(second));
  }
  const requestID = randomUUID();
  const result = await send({ ...batch, requestID });
  assert.deepEqual(result, { requestID, target: first, status: "removed" });
  assert.ok(!existsSync(first) && existsSync(second));
  for (const patch of [
    { index: 0 },
    { index: 1, requestID },
    { index: 1, id: randomUUID() },
    { index: 1, targets: [first, unrelated] },
  ]) {
    assert.equal((await send({ ...batch, ...patch })).error, true);
    assert.ok(existsSync(second));
  }
  assert.equal((await send({ ...batch, index: 1 })).status, "removed");
  assert.ok(!existsSync(second));
  assert.equal(readFileSync(unrelated, "utf8"), "tracked");
  assert.equal((await send({ ...batch, id: randomUUID() })).error, true);
  assert.deepEqual((await scan()).targets, []);
});

test("an edited cache is held, omitted caches survive, and identifiers cannot be replayed", async (t) => {
  const { send, scan } = harness(t);
  const batch = await scan();
  const [first, second] = batch.targets;
  const file = join(second, "generated");
  writeFileSync(file, "new build");
  const changed = await send({ ...batch, targets: [second] });
  assert.equal(changed.target, second);
  assert.equal(changed.status, "held");
  assert.equal(readFileSync(file, "utf8"), "new build");
  const next = await scan();
  assert.deepEqual(next.targets, [first]);
  assert.equal((await send({ ...next, id: batch.id })).error, true);
  assert.ok(existsSync(first));
  assert.equal((await send(next)).status, "removed");
  assert.equal(readFileSync(file, "utf8"), "new build");
});

test("fixture policy changes retire the session even after restoration", async (t) => {
  const { scan, send } = harness(t);
  const batch = await scan();
  const home = dirname(dirname(batch.targets[0]));
  assert.equal(dirname(home), realpathSync("/tmp"));
  assert.match(basename(home), /^storage-apply-[a-zA-Z0-9]+$/);
  const config = join(home, ".config/engineering-managers/maintenance.json");
  assert.equal(realpathSync(config), config);
  const original = readFileSync(config);
  writeFileSync(config, "{}");
  assert.equal((await send({ operation: "scan" })).error, true);
  writeFileSync(config, original);
  assert.equal((await send(batch)).error, true);
  assert.ok(batch.targets.every((path) => existsSync(join(path, "generated"))));
});

test("the launcher rejects arbitrary commands and additional arguments", () => {
  const script = fileURLToPath(
    new URL("../scripts/rehearse-caches.mjs", import.meta.url),
  );
  for (const args of [
    [],
    ["relative/path"],
    [process.execPath],
    [process.execPath, "--config"],
  ]) {
    const result = spawnSync(process.execPath, [script, ...args], {
      env: {},
      encoding: "utf8",
    });
    assert.equal(result.status, 1);
    assert.match(result.stderr, /isolated StorageBar/);
    assert.doesNotMatch(result.stderr, /Fixture:|App PID:/);
  }
});
