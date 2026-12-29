import { spawnSync } from "node:child_process";
import process from "node:process";
import { fileURLToPath, URL } from "node:url";
import { scanFixture } from "./scan-fixture.mjs";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { test } from "node:test";
import { history } from "../dist/maintenance/history.js";
import { review } from "../dist/maintenance/review.js";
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
  const { base, events } = scanFixture(t);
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
        env: {
          HOME: base,
          PATH: base,
          STORAGEBAR_SCAN_LOCK_DIRECTORY: join(base, "locks"),
        },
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
