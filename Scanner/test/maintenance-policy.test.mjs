import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { execFileSync, spawnSync } from "node:child_process";
import process, { execPath } from "node:process";
import { fileURLToPath, URL } from "node:url";
import { test } from "node:test";
import { inventoryDocker } from "../dist/maintenance/docker.js";
import { recheck } from "../dist/maintenance/review.js";
import { atLeastDaysOld, dayMs, diskLevel } from "../dist/maintenance/model.js";

const now = Date.parse("2026-12-04T12:00:00Z");
const past = (days) => new Date(now - days * dayMs).toISOString();

test("the idle limits are inclusive and disk alerts use free decimal gigabytes", () => {
  for (const days of [7, 14]) {
    const boundary = now - days * dayMs;
    assert.equal(atLeastDaysOld(boundary, days, now), true);
    assert.equal(atLeastDaysOld(boundary + 1, days, now), false);
    assert.equal(atLeastDaysOld(null, days, now), false);
  }
  assert.equal(diskLevel(500e9, 500, 250), "normal");
  assert.equal(diskLevel(500e9 - 1, 500, 250), "warning");
  assert.equal(diskLevel(250e9, 500, 250), "warning");
  assert.equal(diskLevel(250e9 - 1, 500, 250), "critical");
});

function dockerFixture(containers, endpoint = "unix:///tmp/orbstack.sock") {
  const rows = containers.map((data, i) => [
    String(i + 1).padStart(64, "0"),
    `/sample-${i}`,
    data.status ?? "exited",
    data.finished ?? past(7),
    {
      "maintenance.disposable": data.disposable === false ? "false" : "true",
      ...(data.expires ? { "maintenance.expires-at": data.expires } : {}),
    },
    data.mounts ?? [],
    data.restart ?? "no",
    1024,
    "sha256:" + "a".repeat(64),
  ]);
  return (program, args) => {
    assert.equal(program, "docker");
    assert.deepEqual(args.slice(0, 2), ["--context", "orbstack"]);
    const key = args.slice(2, 4).join(" ");
    if (key === "context inspect")
      return { status: 0, output: JSON.stringify(endpoint) };
    if (key === "info --format") return { status: 0, output: "fixture-engine" };
    if (key === "container ls")
      return { status: 0, output: rows.map((row) => row[0]).join("\n") };
    if (key === "container inspect") {
      return {
        status: 0,
        output: rows
          .map((row) => row.map((v) => JSON.stringify(v)).join("\t"))
          .join("\n"),
      };
    }
    if (key === "image ls")
      return { status: 0, output: "sha256:" + "a".repeat(64) };
    if (key === "system df") {
      return {
        status: 0,
        output: JSON.stringify({
          Type: "Images",
          Size: "10GB",
          Reclaimable: "3GB",
        }),
      };
    }
    throw new Error(`Unexpected Docker command: ${key}`);
  };
}

test("Docker policy uses when a container stopped and requires opt-in", () => {
  const run = dockerFixture([
    { created: past(40), finished: past(1) },
    { finished: past(7) },
    { finished: past(8), disposable: false },
    { finished: past(8), mounts: [{ Type: "volume" }] },
    { finished: past(8), restart: "unless-stopped" },
    { status: "running", expires: past(1) },
    { status: "running" },
    { finished: "0001-01-01T00:00:00Z" },
    { status: "paused", expires: past(8) },
  ]);
  const result = inventoryDocker({ orbStack: true, stoppedDays: 7 }, run, now);
  assert.deepEqual(result.issues, []);
  assert.deepEqual(
    result.entries.map(({ decision, action }) => `${decision} ${action}`),
    [
      "hold remove",
      "candidate remove",
      "hold remove",
      "hold remove",
      "hold remove",
      "candidate stop",
      "hold stop",
      "hold remove",
      "hold remove",
    ],
  );
  assert.equal(result.entries[1].lastActivityAt, past(7));
  assert.equal(result.entries[1].estimatedBytes, 1024);
  assert.equal(result.entries[5].estimatedBytes, null);
  assert.equal(result.usage[0].reclaimable, "3GB");
});

test("running job labels accept UTC minutes without relaxing stop timestamps", () => {
  const run = dockerFixture([
    { status: "running", expires: "2026-12-03T12:00Z" },
    { status: "running", expires: "2026-12-04T12:00Z" },
    { status: "running", expires: "2026-12-04T12:01Z" },
    { status: "running", expires: "2026-12-03T12:00" },
    { finished: "2026-11-21T12:00Z" },
  ]);
  const result = inventoryDocker({ orbStack: true, stoppedDays: 7 }, run, now);
  assert.deepEqual(result.issues, []);
  assert.deepEqual(
    result.entries.map(({ decision, action }) => [decision, action]),
    [
      ["candidate", "stop"],
      ["candidate", "stop"],
      ["hold", "stop"],
      ["hold", "stop"],
      ["hold", "remove"],
    ],
  );
});

test("a Docker context backed by a remote endpoint is held", () => {
  const calls = [];
  const fixture = dockerFixture([{}], "ssh://example.invalid");
  const result = inventoryDocker(
    { orbStack: true },
    (program, args) => {
      calls.push(args);
      return fixture(program, args);
    },
    now,
  );
  assert.equal(calls.length, 1);
  assert.deepEqual(result.entries, []);
  assert.match(result.issues[0], /Local OrbStack/);
});

test("image review ignores a carried date and cannot inherit from another Docker engine", () => {
  const config = { orbStack: true, stoppedDays: 7 };
  const original = inventoryDocker(
    config,
    dockerFixture([]),
    now - dayMs,
  ).dockerHistory;
  original.objects[0].since = past(30);
  const same = inventoryDocker(config, dockerFixture([]), now, original);
  assert.equal(same.dockerHistory.objects[0].review, false);
  assert.equal(same.dockerHistory.objects[0].since, past(1));
  const other = inventoryDocker(config, dockerFixture([]), now, {
    ...original,
    engineId: "another-engine",
  });
  assert.equal(other.dockerHistory.objects[0].review, false);
  assert.equal(
    other.dockerHistory.objects[0].since,
    new Date(now).toISOString(),
  );
});

test("a container created during inventory prevents carrying image history forward", () => {
  const fixture = dockerFixture([]);
  let lists = 0;
  const run = (name, args) => {
    if (args[2] === "container" && args[3] === "ls" && ++lists > 1)
      return { status: 0, output: "b".repeat(64) };
    return fixture(name, args);
  };
  const report = inventoryDocker({ orbStack: true, stoppedDays: 7 }, run, now);
  assert.match(report.issues.join(" "), /changed during inspection/);
  assert.equal(report.dockerHistory, undefined);
});

test("the CLI produces a read-only report and rejects apply", (t) => {
  const dir = mkdtempSync(join(tmpdir(), "storage-plan-cli-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const config = join(dir, "config.json");
  const original = JSON.stringify({
    diskPath: dir,
    repositories: [],
    orbStack: false,
  });
  writeFileSync(config, original);
  const cli = fileURLToPath(
    new URL("../dist/maintenance/cli.js", import.meta.url),
  );
  const out = execFileSync(
    execPath,
    [cli, "plan", "--config", config, "--json"],
    {
      encoding: "utf8",
      env: {
        ...process.env,
        STORAGEBAR_SCAN_LOCK_DIRECTORY: join(dir, "locks"),
      },
    },
  );
  const report = JSON.parse(out);
  assert.equal(report.mode, "plan");
  assert.deepEqual(report.entries, []);
  assert.equal(report.disk.path, dir);
  assert.equal(readFileSync(config, "utf8"), original);
  assert.equal(
    spawnSync(execPath, [cli, "apply", "--config", config]).status,
    1,
  );
});

test("stop-time precision survives inventory and seven-day eligibility", () => {
  const times = [
    ["2026-11-27T12:00:00.000000001Z", "hold"],
    ["2026-11-27T12:00:00.000000000Z", "candidate"],
    ["2026-11-27T11:59:59.999999999Z", "candidate"],
    ["2026-11-27T12:00:00Z", "candidate"],
    ["2026-12-04T12:00:00.000000001Z", "hold"],
    ["2026-02-30T01:01:01Z", "hold"],
    ["2026-11-21T24:00:00Z", "hold"],
    ["2026-11-21T00:00:00.1234567890Z", "hold"],
    ["0001-01-01T00:00:00Z", "hold"],
    ["", "hold"],
  ];
  const config = { orbStack: true, stoppedDays: 7 };
  const inventory = inventoryDocker(
    config,
    dockerFixture(times.map(([finished]) => ({ finished }))),
    now,
  );
  assert.deepEqual(inventory.issues, []);
  assert.deepEqual(
    inventory.entries.map((row) => row.decision),
    times.map((pair) => pair[1]),
  );
  assert.deepEqual(
    inventory.entries.slice(0, 5).map((row) => row.finishedAt),
    times.slice(0, 5).map((pair) => pair[0]),
  );
  assert(
    inventory.entries
      .slice(5)
      .every((row) => row.lastActivityAt === null && !row.finishedAt),
  );
});

test("another exit in the same millisecond retires the old container review", () => {
  const scan = (finished, when) => ({
    mode: "plan",
    schemaVersion: 2,
    observedAt: new Date(when).toISOString(),
    reviewPolicy: { configFingerprint: "policy" },
    ...inventoryDocker(
      { orbStack: true, stoppedDays: 7 },
      dockerFixture([{ finished }]),
      when,
    ),
  });
  const time = "2026-11-26T12:00:00.000000001Z";
  const initial = scan(time, now);
  const id = "1".padStart(64, "0");
  const verify = (finish) =>
    recheck(initial, scan(finish, now + 1), "container", id, now + 1);
  assert.equal(verify(time).target, id);
  assert.throws(() => verify("2026-11-26T12:00:00.000000002Z"), /changed/);
  assert.throws(() => verify(new Date(now).toISOString()));
});
