import { spawnSync } from "node:child_process";
import process from "node:process";
import { fileURLToPath, URL } from "node:url";
import { scanFixture } from "./scan-fixture.mjs";
import assert from "node:assert/strict";
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { test } from "node:test";
import { history } from "../dist/maintenance/history.js";
import { review, verificationScope } from "../dist/maintenance/review.js";
import { writeArchive } from "./image-archive.mjs";
import { dayMs } from "../dist/maintenance/model.js";

const now = Date.parse("2026-12-29T15:00:00.000Z");
const image = "sha256:" + "a".repeat(64);
const read = (path) => JSON.parse(readFileSync(path, "utf8"));

function sample(t) {
  const root = mkdtempSync(join(tmpdir(), "image-proof-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const [daily, ...prior] = writeArchive(
    root,
    history(now + dayMs, [], [image], "same-engine"),
    31,
  );
  const current = read(daily);
  const row = current.dockerHistory.objects[0];
  row.since = row.firstSeen = new Date(now - 30 * dayMs).toISOString();
  row.review = true;
  writeFileSync(daily, JSON.stringify(current));
  return { root, daily, prior };
}

test("later publication cannot rewrite a still-fresh manual review", (t) => {
  const { root, daily } = sample(t);
  const manual = join(root, "manual.json");
  const document = read(daily);
  writeFileSync(manual, JSON.stringify(document));
  rmSync(daily);
  const expected = review(manual, "image", now).targets;
  assert.equal(expected.length, 1);
  const when = new Date(now + 1000).toISOString();
  document.observedAt = when;
  document.dockerHistory.observedAt = when;
  writeFileSync(daily, JSON.stringify(document));
  assert.deepEqual(review(manual, "image", now + 2000).targets, expected);
  assert.equal(review(daily, "image", now + 2000).targets.length, 1);
  writeFileSync(daily, "{");
  assert.deepEqual(review(manual, "image", now + 2000).targets, []);
});

test("saved daily review rejects mismatched monitoring day", (t) => {
  const { daily } = sample(t);
  const document = read(daily);
  document.monitoring = { day: "2026-12-30", timezone: "America/Phoenix" };
  writeFileSync(daily, JSON.stringify(document));
  assert.throws(() => review(daily, "image", now), /Invalid observation/);
});

test("a missing container observation breaks an otherwise complete interval", (t) => {
  const { prior, daily } = sample(t);
  const path = prior[14];
  const document = read(path);
  document.entries = [
    {
      resource: "container",
      action: "remove",
      decision: "hold",
      target: "/job (" + "b".repeat(64) + ")",
      reasons: [],
    },
  ];
  writeFileSync(path, JSON.stringify(document));
  assert.deepEqual(review(daily, "image", now).targets, []);
});

test("missing explicit previous input fails the manual CLI before inventory", (t) => {
  const { base, events, inventoryEnv } = scanFixture(t);
  const cli = fileURLToPath(
    new URL("../dist/maintenance/cli.js", import.meta.url),
  );
  for (const name of ["prior.json", "2010-01-01.json"]) {
    const result = spawnSync(
      process.execPath,
      [
        cli,
        "plan",
        "--json",
        "--config",
        join(base, "config.json"),
        "--previous",
        join(base, name),
      ],
      {
        env: inventoryEnv,
        encoding: "utf8",
      },
    );
    assert.equal(result.status, 1, result.stderr);
    assert.equal(result.stdout, "");
    assert.match(result.stderr, /"event":"failed"/);
    assert.match(result.stderr, /inventory-unavailable/);
    assert.deepEqual(events(), []);
  }
});

test("a manual hold survives loss of today's referenced observation", (t) => {
  const { root, daily } = sample(t);
  const manual = join(root, "manual.json");
  const saved = read(daily);
  const row = saved.dockerHistory.objects[0];
  row.review = false;
  row.since = saved.observedAt;
  row.lastUsed = new Date(now - 10_000).toISOString();
  writeFileSync(manual, JSON.stringify(saved));
  rmSync(daily);
  assert.deepEqual(review(manual, "image", now + 1).targets, []);
  row.review = true;
  row.since = new Date(now - 30 * dayMs).toISOString();
  writeFileSync(manual, JSON.stringify(saved));
  assert.deepEqual(review(manual, "image", now + 1).targets, []);
});

test("a future archive observation cannot be skipped like a later publication", (t) => {
  const { root, daily } = sample(t);
  const manual = join(root, "manual.json");
  const current = read(daily);
  writeFileSync(manual, JSON.stringify(current));
  current.observedAt = current.dockerHistory.observedAt = new Date(
    now + 1000,
  ).toISOString();
  writeFileSync(daily, JSON.stringify(current));
  assert.deepEqual(review(manual, "image", now + 1).targets, []);
  assert.equal(review(manual, "image", now + 1001).targets.length, 1);
});

test("an image marked referenced without an observed container breaks the day", (t) => {
  const { prior, daily } = sample(t);
  const bad = read(prior[6]);
  bad.dockerHistory.objects.push({
    ...bad.dockerHistory.objects[0],
    id: "sha256:" + "e".repeat(64),
    state: "referenced",
  });
  writeFileSync(prior[6], JSON.stringify(bad));
  assert.deepEqual(review(daily, "image", now).targets, []);
});

test("a manual file named by date respects a separate archive", (t) => {
  const { root, daily } = sample(t);
  const file = join(root, "manual", "2026-12-29.json");
  mkdirSync(join(root, "manual"));
  writeFileSync(file, JSON.stringify(read(daily)));
  rmSync(daily);
  const old = process.env.STORAGEBAR_SCAN_REPORT_DIRECTORY;
  process.env.STORAGEBAR_SCAN_REPORT_DIRECTORY = root;
  t.after(() => {
    if (old === undefined) delete process.env.STORAGEBAR_SCAN_REPORT_DIRECTORY;
    else process.env.STORAGEBAR_SCAN_REPORT_DIRECTORY = old;
  });
  assert.equal(review(file, "image", now).targets.length, 1);
});

test("manual review uses the same Phoenix date as the archive lookup at midnight", async (t) => {
  const { base, reports, start } = scanFixture(t);
  mkdirSync(reports);
  const before = Date.parse("2026-12-29T06:59:59.999Z");
  writeArchive(
    reports,
    history(before, [], [image], "storagebar-fixture-engine"),
    30,
  );
  writeFileSync(
    join(base, "clock.mjs"),
    `
    import fs from "node:fs";
    import { syncBuiltinESMExports } from "node:module";
    const read=fs.readdirSync;
    let now=${before};
    Date.now=()=>now;
    fs.readdirSync=(path,...args)=>{
      const files=read(path,...args);
      if (path===process.env.STORAGEBAR_SCAN_REPORT_DIRECTORY) now+=2;
      return files;
    };
    syncBuiltinESMExports();
  `,
  );
  const result = await start("manual", { fixedClock: true }).closed;
  assert.equal(result.code, 0, result.stderr);
  const plan = JSON.parse(result.stdout);
  assert.equal(plan.observedAt, new Date(before).toISOString());
  assert.equal(plan.dockerHistory.objects[0].review, true);
  const manual = join(reports, "manual.json");
  writeFileSync(manual, result.stdout);
  assert.equal(review(manual, "image", before + 2).targets.length, 1);
});

test("replay distinguishes a changed start from a short interval", (t) => {
  const { root, daily, prior } = sample(t);
  const current = read(daily);
  const oldest = writeArchive(
    root,
    history(now - 30 * dayMs, [], [image], "same-engine"),
    1,
  )[0];
  current.dockerHistory.objects[0].since = read(oldest).observedAt;
  writeFileSync(daily, JSON.stringify(current));
  assert.equal(review(daily, "image", now).targets.length, 1);
  rmSync(oldest);
  const changed = review(daily, "image", now);
  assert.equal(changed.targets.length, 0);
  assert.equal(changed.holds["Image evidence changed since scan"], 1);
  assert.equal(changed.holds["Less than 30 days continuously unreferenced"], 0);
  rmSync(prior.at(-1));
  assert.equal(
    review(daily, "image", now).holds[
      "Less than 30 days continuously unreferenced"
    ],
    1,
  );
});

test("paused containers retain the last running observation only through a complete chain", () => {
  const engine = "same-engine";
  const id = "a".repeat(64);
  const scan = (time, status, prior) =>
    history(
      time,
      [{ id, image, status, stoppedAt: null }],
      [image],
      engine,
      prior,
    );
  const active = scan(now, "running");
  const paused = scan(now + dayMs, "paused", active);
  assert.equal(paused.objects[0].lastUsed, active.observedAt);
  assert.equal(paused.objects[1].state, "referenced");
  assert.equal(
    scan(now + 2 * dayMs, "paused", active).objects[0].lastUsed,
    null,
  );
  assert.equal(
    scan(now + dayMs, "paused", { ...active, engineId: "different-engine" })
      .objects[0].lastUsed,
    null,
  );
});

test("a missing archive day cannot silently shrink verification to one surviving image", (t) => {
  const { root } = sample(t);
  const second = "sha256:" + "c".repeat(64);
  const [daily, ...previous] = writeArchive(
    root,
    history(now + dayMs, [], [image, second], "same-engine"),
    32,
  );
  const oldest = previous.at(-1);
  const first = read(oldest);
  first.dockerHistory.objects = first.dockerHistory.objects.filter(
    (r) => r.id === second,
  );
  writeFileSync(oldest, JSON.stringify(first));
  const plan = read(daily);
  for (const row of plan.dockerHistory.objects) {
    row.review = true;
    row.firstSeen = row.since = new Date(
      now - (row.id === image ? 30 : 31) * dayMs,
    ).toISOString();
  }
  writeFileSync(daily, JSON.stringify(plan));
  const scope = (target) =>
    verificationScope(plan, "image", target, daily).targets.map(
      (row) => row.target,
    );
  assert.deepEqual(scope().sort(), [image, second]);
  rmSync(oldest);
  assert.deepEqual(
    review(daily, "image", now).targets.map((row) => row.target),
    [image],
  );
  assert.throws(() => scope(), /verification scope changed/);
  assert.deepEqual(scope(image), [image]);
  assert.throws(() => scope(second));
});
