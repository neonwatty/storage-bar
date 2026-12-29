import assert from "node:assert/strict";
import { Buffer } from "node:buffer";
import { spawn, spawnSync } from "node:child_process";
import console from "node:console";
import { createHash, randomUUID } from "node:crypto";
import { once } from "node:events";
import {
  chmodSync,
  closeSync,
  constants,
  openSync,
  readFileSync,
  readSync,
  renameSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";
import process from "node:process";
import { test } from "node:test";
import { setTimeout } from "node:timers/promises";
import { fileURLToPath, URL } from "node:url";
import { dayMs } from "../dist/maintenance/model.js";
import { fixture } from "./proposal-fixture.mjs";

const cli = fileURLToPath(
  new URL("../dist/maintenance/cli.js", import.meta.url),
);
const observation = randomUUID();
const review = {
  observationID: observation,
  policyFingerprint: "a".repeat(64),
  engine: "fixture",
};

function setup(t) {
  const env = fixture(t);
  const row = {
    resource: "generated-output",
    target: join(env.home, "project/.next"),
  };
  const another = { ...row, target: join(env.home, "elsewhere/node_modules") };
  const status = {
    schemaVersion: 6,
    review,
    observedAt: new Date(Date.now() - 2000).toISOString(),
    candidates: [row, another].map((item) => ({
      ...item,
      estimatedBytes: 512,
      idleDays: 15,
    })),
    freeBytes: 0,
    held: [],
    receipts: [],
  };
  const args = [
    "request",
    "--observation",
    observation,
    "--target",
    row.target,
  ];
  env.write(status);
  const pipe = join(env.home, "review.fifo");
  function publish(value) {
    const temp = join(env.home, "next");
    writeFileSync(temp, JSON.stringify(value), { mode: 0o600 });
    renameSync(temp, env.path);
  }
  return { ...env, publish, pipe, args, status, row, another };
}

function receiver(t, pipe) {
  assert.equal(spawnSync("mkfifo", ["-m", "600", pipe]).status, 0);
  const fd = openSync(pipe, constants.O_RDONLY | constants.O_NONBLOCK);
  t.after(() => closeSync(fd));
  return async function receive(count = 1) {
    const data = Buffer.alloc(1024);
    let input = "";
    for (let attempt = 0; attempt < 200; attempt++) {
      try {
        const size = readSync(fd, data, 0, data.length, null);
        input += data.toString("utf8", 0, size);
        const lines = input.split("\n");
        if (lines.length === count + 1)
          return lines.slice(0, count).map((line) => JSON.parse(line));
      } catch (error) {
        if (error.code !== "EAGAIN") throw error;
      }
      await setTimeout(20);
    }
    assert.fail(
      `Expected ${count} requests, got ${input.split("\n").length - 1}`,
    );
  };
}

function start(t, env, ...extra) {
  const child = spawn(
    process.execPath,
    [cli, ...env.args, ...extra, "--snapshot", env.path],
    {
      cwd: env.home,
      env: { HOME: env.home, STORAGEBAR_APPROVED: "true" },
    },
  );
  t.after(() => {
    if (child.exitCode === null) child.kill();
  });
  child.stdin.on("error", () => {});
  child.stdin.end("yes\n");
  let output = "";
  child.stdout.on("data", (chunk) => {
    output += chunk;
  });
  return once(child, "close").then(([code]) => ({
    code,
    value: JSON.parse(output),
  }));
}

test("two requests have no effect until an exact owner-linked receipt appears", async (t) => {
  const env = setup(t);
  const { path, pipe, row, another, status, run, publish } = env;
  const receive = receiver(t, pipe);
  const original = readFileSync(path);
  const children = [
    start(t, env, "--target", another.target),
    start(t, env, "--target", another.target),
  ];
  const messages = await receive(2);
  assert.deepEqual(readFileSync(path), original);
  const [version, requestID, expires, digest, indices, effects] = messages[0];
  assert.equal(version, 1);
  assert.notEqual(requestID, messages[1][1]);
  assert.ok(expires > Date.now() && expires <= Date.now() + 120000);
  assert.equal(digest, createHash("sha256").update(original).digest("hex"));
  assert.deepEqual(indices, [0, 1]);
  assert.deepEqual(effects, [
    "removeGeneratedOutput",
    "removeDependenciesRequireReinstall",
  ]);
  const busy = {
    ...status,
    review: null,
    observedAt: null,
    freeBytes: null,
    candidates: [],
  };
  publish(busy);
  await setTimeout(350);
  const id = randomUUID();
  const receipt = {
    id,
    requestID: requestID.toUpperCase(),
    date: new Date().toISOString(),
    results: [
      { ...row, status: "removed", detail: null },
      { ...another, status: "notRun", detail: "Interrupted" },
    ],
  };
  publish({ ...busy, receipts: [receipt] });
  const answers = (await Promise.all(children)).sort((a, b) => a.code - b.code);
  assert.deepEqual(answers[0], {
    code: 0,
    value: run(0, "receipt", "--id", id),
  });
  assert.deepEqual(answers[0].value.receipt, receipt);
  assert.equal(answers[1].code, 2);
  assert.equal(answers[1].value.reason, "selectionChanged");
  assert.equal(run(2, ...env.args).reason, "incomplete");
});

test("a changed projection or a receipt for another effect refuses the request", async (t) => {
  for (const failure of ["policy", "effect", "history"]) {
    const env = setup(t);
    const read = receiver(t, env.pipe);
    const pending = start(t, env);
    const [[, requestID]] = await read();
    // Keep both history rows valid on their own. Only the link is duplicated.
    const target = failure === "effect" ? env.another : env.row;
    const receipt = {
      id: randomUUID(),
      requestID,
      date: new Date().toISOString(),
      results: [{ ...target, status: "removed", detail: null }],
    };
    const changed = {
      policy: { review: { ...review, policyFingerprint: "b".repeat(64) } },
      effect: { receipts: [receipt] },
      history: { receipts: [receipt, { ...receipt, id: randomUUID() }] },
    };
    env.publish({ ...env.status, ...changed[failure] });
    const result = await pending;
    assert.equal(result.code, 2);
    assert.equal(
      result.value.reason,
      failure === "policy" ? "observationChanged" : "invalid",
    );
  }
});

test("a receipt arriving after expiry during a poll stays in History only", async (t) => {
  const env = setup(t);
  const receive = receiver(t, env.pipe);
  const { requestCleanup } = await import("../dist/maintenance/request.js");
  const log = t.mock.method(console, "log", () => {});
  const pending = requestCleanup(env.path, {
    observation,
    targets: [env.row.target],
  });
  const [[, requestID, expires]] = await receive();
  t.mock.method(Date, "now", () => expires + 1);
  const receipt = {
    id: randomUUID(),
    requestID,
    date: new Date(expires + 1).toISOString(),
    results: [{ ...env.row, status: "removed", detail: null }],
  };
  env.publish({ ...env.status, receipts: [receipt] });
  assert.equal(await pending, 2);
  assert.equal(
    JSON.parse(log.mock.calls[0].arguments[0]).reason,
    "requestExpired",
  );
});

test("an unanswered request expires without accepting stdin or environment approval", async (t) => {
  const env = setup(t);
  const read = receiver(t, env.pipe);
  env.write({
    ...env.status,
    observedAt: new Date(Date.now() - dayMs + 1800).toISOString(),
  });
  const original = readFileSync(env.path);
  const pending = start(t, env);
  await read();
  const answer = await pending;
  assert.equal(answer.code, 2);
  assert.equal(answer.value.reason, "requestExpired");
  assert.deepEqual(readFileSync(env.path), original);
  assert.equal(env.run(2, ...env.args).reason, "stale");
});

test("requests fail closed on malformed arguments, retired observations and non-pipes", (t) => {
  const { args, path, pipe, run, status, write, row } = setup(t);
  for (const invalid of [
    ["--approve"],
    ["--clock", "0"],
    ["--id", observation],
    ["--snapshot", path],
    ["--observation", observation],
  ]) {
    assert.equal(run(1, ...args, ...invalid).reason, "invalidArguments");
  }
  assert.equal(
    run(2, ...args, "--target", row.target).reason,
    "invalidSelection",
  );
  assert.equal(run(2, ...args).reason, "reviewUnavailable");
  write({ ...status, schemaVersion: 5 });
  assert.equal(run(2, ...args).reason, "unsupported");
  write({ ...status, review: { ...review, observationID: randomUUID() } });
  assert.equal(run(2, ...args).reason, "observationChanged");
  write(status);
  symlinkSync(path, pipe);
  const original = readFileSync(path);
  assert.equal(run(2, ...args).reason, "reviewUnavailable");
  assert.deepEqual(readFileSync(path), original);
});

test("no caller can replace an ordinary file with a request", (t) => {
  const { args, pipe, run } = setup(t);
  writeFileSync(pipe, "unchanged", { mode: 0o600 });
  assert.equal(run(2, ...args).reason, "reviewUnavailable");
  assert.equal(readFileSync(pipe, "utf8"), "unchanged");
});

test("a nonprivate pipe or a changed legacy snapshot cannot receive a request", async (t) => {
  const env = setup(t);
  receiver(t, env.pipe);
  chmodSync(env.pipe, 0o640);
  assert.equal(env.run(2, ...env.args).reason, "reviewUnavailable");
  chmodSync(env.pipe, 0o600);
  const { requestCleanup } = await import("../dist/maintenance/request.js");
  const log = t.mock.method(console, "log", () => {});
  const original = readFileSync(env.path, "utf8");
  env.publish({ ...env.status, review: { ...review, engine: "different" } });
  const result = await requestCleanup(
    env.path,
    { observation, targets: [env.row.target] },
    original,
  );
  assert.equal(result, 2);
  assert.equal(
    JSON.parse(log.mock.calls[0].arguments[0]).reason,
    "observationChanged",
  );
});
