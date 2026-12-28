import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import {
  existsSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import process, { execPath } from "node:process";
import { test } from "node:test";
import { fileURLToPath, URL } from "node:url";

const manual = fileURLToPath(
  new URL("../dist/maintenance/cli.js", import.meta.url),
);
const scheduled = fileURLToPath(new URL("../daily.mjs", import.meta.url));

function run(entry, args, fixture) {
  const result = spawnSync(execPath, [entry, ...args], {
    encoding: "utf8",
    env: {
      ...process.env,
      STORAGEBAR_SCAN_LOCK_DIRECTORY: join(fixture, "locks"),
    },
  });
  if (result.error) throw result.error;
  assert.equal(result.status, 0, result.stderr);
  return result.stdout;
}

test("the standalone entry points share explicit policy and write a dated report", (t) => {
  const fixture = mkdtempSync(join(tmpdir(), "storagebar-scanner-"));
  t.after(() => rmSync(fixture, { recursive: true, force: true }));
  const config = join(fixture, "maintenance.json");
  const reports = join(fixture, "daily");
  writeFileSync(
    config,
    JSON.stringify({
      diskPath: fixture,
      repositories: [],
      orbStack: false,
      worktreeDays: 7,
    }),
  );
  const plan = JSON.parse(
    run(manual, ["plan", "--config", config, "--json"], fixture),
  );
  const args = ["--config", config, "--report-dir", reports];
  run(scheduled, args, fixture);

  const files = readdirSync(reports);
  assert.equal(files.length, 1);
  assert.match(files[0], /^\d{4}-\d{2}-\d{2}\.json$/);
  const path = join(reports, files[0]);
  const report = JSON.parse(readFileSync(path, "utf8"));
  assert.equal(report.mode, "plan");
  assert.equal(report.schemaVersion, plan.schemaVersion);
  assert.deepEqual(report.reviewPolicy, plan.reviewPolicy);
  assert.match(report.activity.interpretation, /worktrees 7d$/);
  assert.deepEqual(report.issues, []);
});

test("scheduled execution requires paths instead of guessing a destination", (t) => {
  const fixture = mkdtempSync(join(tmpdir(), "storagebar-scanner-"));
  t.after(() => rmSync(fixture, { recursive: true, force: true }));
  const reports = join(fixture, "daily");
  const result = spawnSync(
    execPath,
    [scheduled, "--config", "relative.json", "--report-dir", reports],
    { encoding: "utf8" },
  );
  assert.equal(result.status, 1);
  assert.match(result.stderr, /Usage: storage-maintenance-daily/);
  assert.equal(existsSync(reports), false);
});
