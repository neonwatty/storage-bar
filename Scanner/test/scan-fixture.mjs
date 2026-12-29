import { spawn } from "node:child_process";
import {
  appendFileSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { performance } from "node:perf_hooks";
import process, { execPath } from "node:process";
import { setTimeout } from "node:timers/promises";
import { fileURLToPath, URL } from "node:url";

const manual = fileURLToPath(
  new URL("../dist/maintenance/cli.js", import.meta.url),
);
const scheduled = fileURLToPath(new URL("../daily.mjs", import.meta.url));

export function scanFixture(t, { includeContainer = false } = {}) {
  const base = mkdtempSync(join(tmpdir(), "storagebar-scan-lock-"));
  const reports = join(base, "daily");
  const config = join(base, "config.json");
  const timeline = join(base, "timeline");
  const clockChanged = join(base, "clock-changed");
  const children = [];
  t.after(() => stopScans(base, children));
  writeFileSync(
    config,
    JSON.stringify({
      diskPath: base,
      repositories: [],
      orbStack: true,
      worktreeDays: 7,
    }),
  );
  writeFileSync(timeline, "");
  const docker = join(base, "docker");
  writeFileSync(docker, dockerScript(includeContainer), { mode: 0o700 });
  const clock = fixtureClock(base);
  const start = (
    type,
    { pause = false, fixedClock = false, configFile = config, runId = "" } = {},
  ) => {
    const tag = type + "-" + children.length;
    const release = join(base, tag + ".release");
    const args =
      type === "manual"
        ? [manual, "plan", "--config", configFile, "--json"]
        : [scheduled, "--config", configFile, "--report-dir", reports];
    const child = spawnScan(fixedClock ? ["--import", clock, ...args] : args, {
      PATH: base + ":" + process.env.PATH,
      STORAGEBAR_SCAN_LOCK_DIRECTORY: join(base, "locks"),
      STORAGEBAR_SCAN_REPORT_DIRECTORY: reports,
      STORAGEBAR_SCAN_RUN_ID: runId,
      FIXTURE_TIMELINE: timeline,
      FIXTURE_TAG: tag,
      FIXTURE_RELEASE: pause ? release : "",
      FIXTURE_CLOCK_CHANGED: clockChanged,
    });
    const fixture = {
      ...child,
      tag,
      release: () => appendFileSync(release, ""),
    };
    children.push(fixture);
    return fixture;
  };
  return {
    base,
    inventoryEnv: inventoryEnv(base, timeline),
    reports,
    start,
    advanceClock: () => appendFileSync(clockChanged, ""),
    events: () =>
      readFileSync(timeline, "utf8").trim().split("\n").filter(Boolean),
  };
}

function inventoryEnv(base, timeline) {
  return {
    HOME: base,
    PATH: base,
    FIXTURE_TAG: "direct",
    FIXTURE_TIMELINE: timeline,
    STORAGEBAR_SCAN_LOCK_DIRECTORY: join(base, "locks"),
  };
}

function fixtureClock(base) {
  const clock = join(base, "clock.mjs");
  writeFileSync(
    clock,
    `
    import { existsSync } from "node:fs";
    Date.now = () => Date.parse(existsSync(process.env.FIXTURE_CLOCK_CHANGED)
      ? "2026-12-29T07:01:00Z" : "2026-12-29T06:59:00Z");
  `,
  );
  return clock;
}

async function stopScans(base, children) {
  for (const child of children) {
    child.release();
    child.process.kill("SIGKILL");
  }
  await Promise.allSettled(children.map((child) => child.closed));
  rmSync(base, { recursive: true, force: true });
}

function spawnScan(args, environment) {
  const child = spawn(execPath, args, {
    env: { ...process.env, ...environment },
    stdio: ["ignore", "pipe", "pipe"],
  });
  let stdout = "";
  let stderr = "";
  child.stdout.setEncoding("utf8").on("data", (part) => {
    stdout += part;
  });
  child.stderr.setEncoding("utf8").on("data", (part) => {
    stderr += part;
  });
  const closed = new Promise((resolve, reject) => {
    child.once("error", reject);
    child.once("close", (code, signal) =>
      resolve({ code, signal, stdout, stderr }),
    );
  });
  const events = () =>
    stderr
      .split("\n")
      .slice(0, -1)
      .filter((line) => line.startsWith("storagebar-scan "))
      .map((line) => JSON.parse(line.slice("storagebar-scan ".length)));
  return { process: child, closed, events };
}

export async function until(predicate) {
  const expires = performance.now() + 5_000;
  while (!predicate()) {
    if (performance.now() >= expires)
      throw new Error("Timed out waiting for a scan fixture");
    await setTimeout(10);
  }
}

function dockerScript(includeContainer) {
  return `#!${execPath}
const fs = require("node:fs");
const { setTimeout } = require("node:timers/promises");
const [subcommand, argument] = process.argv.slice(4);
const command = subcommand + " " + argument;
const tag = process.env.FIXTURE_TAG;
const container = "b".repeat(64);
const image = "sha256:" + "a".repeat(64);
const mark = (name) => fs.appendFileSync(process.env.FIXTURE_TIMELINE, tag + " " + name + "\\n");
async function run() {
  if (command === "context inspect") {
    mark("enter");
    const owner = process.ppid;
    const gate = process.env.FIXTURE_RELEASE;
    while (gate && !fs.existsSync(gate)) await setTimeout(10);
    if (process.ppid !== owner) {
      mark("orphan-exit");
      return;
    }
    console.log('"unix:///tmp/storagebar-fixture.sock"');
  } else if (command === "info --format") {
    console.log("storagebar-fixture-engine");
  } else if (command === "image ls") {
    console.log(image);
  } else if (command === "container ls") {
    if (${includeContainer}) console.log(container);
  } else if (command === "container inspect" && ${includeContainer}) {
    console.log([container, "/fixture-container", "exited", "2026-12-22T06:59:00.000Z",
      { "maintenance.disposable": "true" }, [], "no", 1024, image]
      .map((value) => JSON.stringify(value)).join("\t"));
  } else if (command === "system df") {
    mark("exit");
    console.log('{"Type":"Images","Size":"1GB","Reclaimable":"0B"}');
  } else {
    process.exitCode = 1;
  }
}
run();
`;
}
