import assert from "node:assert/strict";
import {
  chmodSync,
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { scanFixture, until } from "./scan-fixture.mjs";

const both = ["manual", "scheduled"];
const held = (job) => job.events().some((event) => event.event === "waiting");

for (const firstType of both) {
  test(`the ${firstType} scan owns the inventory while the other waits`, async (t) => {
    const fixture = scanFixture(t);
    const owner = fixture.start(firstType, { pause: true });
    await until(() => fixture.events().includes(owner.tag + " enter"));
    const waiter = fixture.start(both.find((type) => type !== firstType));
    await until(() => held(waiter));
    assert.deepEqual(fixture.events(), [owner.tag + " enter"]);
    owner.release();

    const results = await Promise.all([owner.closed, waiter.closed]);
    assert.deepEqual(
      results.map(({ code }) => code),
      [0, 0],
    );
    assert.deepEqual(fixture.events(), [
      owner.tag + " enter",
      owner.tag + " exit",
      waiter.tag + " enter",
      waiter.tag + " exit",
    ]);
    const manual = JSON.parse(results[firstType === "manual" ? 0 : 1].stdout);
    const [day] = readdirSync(fixture.reports);
    const archived = JSON.parse(
      readFileSync(join(fixture.reports, day), "utf8"),
    );
    assert.equal(manual.schemaVersion, 2);
    assert.deepEqual(manual.reviewPolicy, archived.reviewPolicy);
    assert.match(archived.activity.interpretation, /worktrees 7d$/);
    const diagnostics = waiter.events();
    assert.deepEqual(
      diagnostics.map(({ event }) => event),
      ["requested", "waiting", "acquired", "finished"],
    );
    assert.equal(new Set(diagnostics.map(({ runId }) => runId)).size, 1);
    assert.ok(diagnostics[2].waitMs > 0);
    if (firstType === "scheduled") {
      assert.equal(
        manual.dockerHistory.objects[0].since,
        archived.dockerHistory.objects[0].since,
      );
    }
  });
}

test("a delayed scheduled scan keeps the request date across Phoenix midnight", async (t) => {
  const fixture = scanFixture(t);
  mkdirSync(fixture.reports);
  const priorDay = join(fixture.reports, "2026-12-27.json");
  const prior = JSON.stringify({
    mode: "plan",
    schemaVersion: 2,
    activity: { available: true },
    disk: { freeBytes: 1 },
    entries: [],
    observedAt: "2026-12-28T06:59:00.000Z",
    issues: [],
    dockerHistory: {
      engineId: "storagebar-fixture-engine",
      observedAt: "2026-12-28T06:59:00.000Z",
      objects: [
        {
          id: "sha256:" + "a".repeat(64),
          kind: "image",
          state: "unreferenced",
          since: "2026-12-20T00:00:00.000Z",
        },
      ],
    },
  });
  writeFileSync(priorDay, prior);
  const owner = fixture.start("manual", { pause: true });
  await until(() => fixture.events().includes(owner.tag + " enter"));
  const scheduled = fixture.start("scheduled", { fixedClock: true });
  await until(() => held(scheduled));
  fixture.advanceClock();
  owner.release();
  assert.equal((await scheduled.closed).code, 0);
  assert.equal((await owner.closed).code, 0);
  const saved = join(fixture.reports, "2026-12-28.json");
  const expected = readFileSync(saved, "utf8");
  const result = JSON.parse(expected);
  assert.equal(result.observedAt, "2026-12-29T07:01:00.000Z");
  assert.equal(
    result.dockerHistory.objects[0].since,
    "2026-12-28T06:59:00.000Z",
  );
  assert.equal(readFileSync(priorDay, "utf8"), prior);
  assert.ok(!existsSync(join(fixture.reports, "2026-12-29.json")));
});

test("a killed lock owner preserves the archive and the waiting scan recovers", async (t) => {
  const fixture = scanFixture(t);
  const killed = fixture.start("scheduled", { pause: true });
  await until(() => fixture.events().includes(killed.tag + " enter"));
  const next = fixture.start("manual");
  await until(() => held(next));
  killed.process.kill("SIGKILL");
  assert.equal((await killed.closed).signal, "SIGKILL");
  const probe = fixture.start("manual");
  await until(() => held(probe));
  assert.deepEqual(fixture.events(), [killed.tag + " enter"]);
  assert.ok(!next.events().some(({ event }) => event === "acquired"));
  killed.release();
  assert.equal((await next.closed).code, 0);
  assert.equal((await probe.closed).code, 0);
  assert.equal(fixture.events()[1], killed.tag + " orphan-exit");
  assert.ok(!existsSync(fixture.reports));
  assert.deepEqual(
    next.events().map(({ event }) => event),
    ["requested", "waiting", "acquired", "finished"],
  );
  const nextDaily = fixture.start("scheduled");
  assert.equal((await nextDaily.closed).code, 0);
  const [name] = readdirSync(fixture.reports);
  const path = join(fixture.reports, name);
  const original = readFileSync(path, "utf8");
  const repeated = fixture.start("scheduled");
  assert.equal((await repeated.closed).code, 0);
  assert.equal(readFileSync(path, "utf8"), original);
  assert.equal(repeated.events().at(-1).outcome, "already-written");
  assert.ok(!fixture.events().some((event) => event.startsWith(repeated.tag)));
});

test("scan failures emit a safe reason and release the shared lock", async (t) => {
  const fixture = scanFixture(t);
  const failed = fixture.start("manual", {
    configFile: join(fixture.base, "private-fixture.json"),
  });
  const result = await failed.closed;
  assert.equal(result.code, 1);
  assert.equal(failed.events().at(-1).outcome, "inventory-unavailable");
  assert.doesNotMatch(result.stderr, /private-fixture|\/Users\/|\/var\//);
  assert.equal((await fixture.start("scheduled").closed).code, 0);
});

test("a nonprivate lock directory prevents inventory and reports the lock failure", async (t) => {
  const fixture = scanFixture(t);
  const directory = join(fixture.base, "locks");
  mkdirSync(directory);
  chmodSync(directory, 0o755);
  const scan = fixture.start("manual");
  const result = await scan.closed;
  assert.equal(result.code, 1);
  assert.deepEqual(fixture.events(), []);
  assert.deepEqual(
    scan.events().map(({ event }) => event),
    ["requested", "failed"],
  );
  assert.equal(scan.events().at(-1).outcome, "lock-unavailable");
});

test("manual history skips an incomplete or unsupported latest dated report", async (t) => {
  const fixture = scanFixture(t);
  const daily = await fixture.start("scheduled").closed;
  assert.equal(daily.code, 0);
  const [name] = readdirSync(fixture.reports);
  const path = join(fixture.reports, name);
  const archive = JSON.parse(readFileSync(path, "utf8"));
  archive.dockerHistory.objects[0].since = "2026-11-01T00:00:00.000Z";
  const foreignDate = new Date(archive.observedAt).toUTCString();
  for (const invalid of [
    { disk: null },
    { activity: { available: false } },
    { schemaVersion: 1 },
    { entries: [null] },
    {
      observedAt: foreignDate,
      dockerHistory: { ...archive.dockerHistory, observedAt: foreignDate },
    },
  ]) {
    writeFileSync(path, JSON.stringify({ ...archive, ...invalid }));
    const manual = await fixture.start("manual").closed;
    assert.equal(manual.code, 0);
    const report = JSON.parse(manual.stdout);
    assert.equal(report.dockerHistory.objects[0].since, report.observedAt);
    assert.equal(report.dockerHistory.objects[0].review, false);
  }
});

test("manual scanner events use the worker's run ID", async (t) => {
  const fixture = scanFixture(t);
  const runId = "62e73ce1-9a63-4b16-bc35-51042be07021";
  const scan = fixture.start("manual", { runId });
  assert.equal((await scan.closed).code, 0);
  assert.deepEqual(
    scan.events().map((event) => event.runId),
    [runId, runId, runId],
  );
});

test("both entry points agree on the exact stopped-container eligibility boundary", async (t) => {
  const fixture = scanFixture(t, { includeContainer: true });
  const manual = await fixture.start("manual", { fixedClock: true }).closed;
  const scheduled = await fixture.start("scheduled", { fixedClock: true })
    .closed;
  assert.equal(manual.code, 0);
  assert.equal(scheduled.code, 0);
  const report = JSON.parse(manual.stdout);
  const archived = JSON.parse(
    readFileSync(join(fixture.reports, "2026-12-28.json"), "utf8"),
  );
  assert.deepEqual(report.reviewPolicy, archived.reviewPolicy);
  assert.equal(report.observedAt, archived.observedAt);
  assert.deepEqual(report.entries, archived.entries);
  assert.equal(report.entries[0].lastActivityAt, "2026-12-22T06:59:00.000Z");
  assert.equal(report.entries[0].decision, "candidate");
});
