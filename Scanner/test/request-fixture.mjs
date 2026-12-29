import assert from "node:assert/strict";
import { Buffer } from "node:buffer";
import { spawn, spawnSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { once } from "node:events";
import {
  closeSync,
  constants,
  openSync,
  readSync,
  renameSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";
import process from "node:process";
import { setTimeout } from "node:timers/promises";
import { fileURLToPath, URL } from "node:url";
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
    env.apply
      ? [
          "--import",
          "data:text/javascript,process.stdin.isTTY%3Dtrue%3Bprocess.stderr.isTTY%3Dtrue",
          cli,
          "apply",
          "--report",
          env.path,
          ...extra,
        ]
      : [cli, ...env.args, ...extra, "--snapshot", env.path],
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

export { observation, review, receiver, setup, start };
