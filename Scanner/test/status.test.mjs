import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import {
  chmodSync,
  linkSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  realpathSync,
  rmSync,
  statSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { test } from "node:test";
import process from "node:process";
import { URL, fileURLToPath } from "node:url";
import { dayMs } from "../dist/maintenance/model.js";
import { snapshotResult } from "../dist/maintenance/status.js";

const cli = fileURLToPath(
  new URL("../dist/maintenance/cli.js", import.meta.url),
);
const id = "87046601-4635-415A-A69E-C39FD5032C70";

function fixture(t) {
  const home = realpathSync(mkdtempSync(join(tmpdir(), "storage-status-")));
  t.after(() => rmSync(home, { recursive: true, force: true }));
  const file = join(
    home,
    "Library/Containers/me.neonwatty.storagebar/Data/Library/Application Support/StorageBar/CacheBatches/status.json",
  );
  const folder = dirname(file);
  mkdirSync(folder, { recursive: true, mode: 0o700 });
  const target = join(home, "repo/.next");
  const other = join(home, "repo/node_modules");
  const date = new Date(Date.now() - 60_000).toISOString();
  const snapshot = {
    schemaVersion: 1,
    observedAt: date,
    freeBytes: 20000,
    ready: [{ target, estimatedBytes: 4096, idleDays: 7 }],
    held: [{ target: other, reason: 'Has "open" files: check later.' }],
    receipts: [
      {
        id,
        date,
        results: [
          {
            target: join(home, "previous/.next"),
            status: "unverified",
            detail: "Interrupted during cleanup",
          },
          { target: other, status: "notRun", detail: "Interrupted" },
        ],
      },
    ],
  };
  function write(data = snapshot) {
    writeFileSync(
      file,
      typeof data === "string" ? data : JSON.stringify(data),
      { mode: 0o600 },
    );
  }
  function run(code, ...args) {
    const result = spawnSync(process.execPath, [cli, ...args], {
      cwd: home,
      env: { HOME: home },
      encoding: "utf8",
    });
    assert.equal(result.stderr, "");
    assert.equal(result.status, code, result.stdout);
    return JSON.parse(result.stdout);
  }
  return { home, file, folder, target, snapshot, write, run };
}

test("default app status and interrupted receipt are read-only", (t) => {
  const { home, file, folder, target, snapshot, write, run } = fixture(t);
  write();
  mkdirSync(target, { recursive: true });
  const sentinels = [
    join(folder, "journal.json"),
    join(folder, "approval.json"),
    join(target, "payload"),
    join(home, "policy.json"),
    join(home, "report.json"),
  ];
  for (const item of sentinels) writeFileSync(item, "unchanged");
  function state() {
    return [home, folder, target, file, ...sentinels].map((path) => {
      const info = statSync(path, { bigint: true });
      return [
        info.ino,
        info.ctimeNs,
        info.isDirectory() ? readdirSync(path) : readFileSync(path),
      ];
    });
  }
  const before = state();
  assert.deepEqual(run(0, "status"), {
    schemaVersion: 1,
    status: "fresh",
    observedAt: snapshot.observedAt,
    freeBytes: 20000,
    readyCount: 1,
    heldCount: 1,
    ready: snapshot.ready,
    held: snapshot.held,
    receiptIDs: [id],
  });
  assert.deepEqual(
    run(0, "receipt", "--snapshot", file, "--id", id.toLowerCase()),
    {
      schemaVersion: 1,
      status: "found",
      receipt: snapshot.receipts[0],
    },
  );
  assert.deepEqual(state(), before);
});

test("receipt lookup preserves all six per-target outcomes and their details", (t) => {
  const { snapshot, write, run, home } = fixture(t);
  const receipt = snapshot.receipts[0];
  receipt.results = [
    "removed",
    "alreadyRemoved",
    "unverified",
    "held",
    "failed",
    "notRun",
  ].map((status, index) => ({
    target: join(home, String(index), ".next-local"),
    status,
    detail: index < 2 ? null : "Check required",
  }));
  write();
  assert.deepEqual(run(0, "receipt", "--id", id).receipt, receipt);
  receipt.results[0].detail = "Unexpected detail";
  write();
  assert.equal(run(2, "receipt", "--id", id).reason, "invalid");
});

test("Ready expires after 24 hours, independently of receipt lookup", (t) => {
  const { snapshot, write, run } = fixture(t);
  const boundary = Date.parse(snapshot.observedAt) + dayMs;
  assert.equal(snapshotResult(snapshot, boundary).status, "fresh");
  assert.equal(snapshotResult(snapshot, boundary + 1).status, "stale");
  snapshot.observedAt = new Date(Date.now() - 2 * dayMs).toISOString();
  write();
  const stale = run(2, "status");
  assert.equal(stale.status, "stale");
  assert.equal(stale.readyCount, 0);
  assert.deepEqual(stale.ready, []);
  assert.deepEqual(stale.held, snapshot.held);
  assert.deepEqual(run(0, "receipt", "--id", id).receipt, snapshot.receipts[0]);
});

test("missing, incomplete and empty status remain distinct", (t) => {
  const { snapshot, write, run, file } = fixture(t);
  assert.deepEqual(run(2, "status", "--snapshot", file), {
    schemaVersion: 1,
    status: "unavailable",
    reason: "missing",
  });
  assert.equal(run(2, "receipt", "--id", id).reason, "missing");
  const empty = { ...snapshot, ready: [], held: [] };
  write({ ...empty, observedAt: null, freeBytes: null });
  assert.deepEqual(run(2, "status"), {
    schemaVersion: 1,
    status: "unavailable",
    reason: "incomplete",
    receiptIDs: [id],
  });
  assert.equal(run(0, "receipt", "--id", id).status, "found");
  write({ ...empty, receipts: [] });
  assert.equal(run(0, "status").readyCount, 0);
  assert.equal(run(2, "receipt", "--id", id).reason, "notFound");
});

test("an unverified path can be Held but never Ready", (t) => {
  const { snapshot, write, run } = fixture(t);
  const result = snapshot.receipts[0].results[0];
  snapshot.held[0].target = "/tmp/line\nbreak\t/.next";
  snapshot.held.push({ target: result.target, reason: "Unverified" });
  write();
  assert.deepEqual(run(0, "status").held, snapshot.held);
  assert.equal(run(0, "receipt", "--id", id).status, "found");
  snapshot.held.pop();
  snapshot.ready[0].target = result.target;
  write();
  assert.equal(run(2, "status").reason, "invalid");
  assert.equal(run(2, "receipt", "--id", id).reason, "invalid");
});

test("malformed or ambiguous status never becomes an empty inventory", (t) => {
  const { snapshot, write, run } = fixture(t);
  const item = snapshot.ready[0];
  const receipt = snapshot.receipts[0];
  const result = receipt.results[0];
  const future = new Date(Date.now() + dayMs).toISOString();
  for (const invalid of [
    { schemaVersion: 2 },
    { approved: true },
    { observedAt: null, freeBytes: null },
    { freeBytes: -1 },
    { observedAt: "2024-02-31T00:00:00.000Z" },
    { observedAt: future },
    { ready: [item, item] },
    { ready: [{ ...item, idleDays: 2.5 }] },
    { ready: [{ ...item, estimatedBytes: undefined }] },
    { ready: [{ ...item, estimatedBytes: null }] },
    { ready: [{ ...item, estimatedBytes: "4096" }] },
    { ready: [{ ...item, target: "/repo\n/.next" }] },
    { ready: [{ ...item, target: "/repo\u202e/.next" }] },
    { ready: [{ ...item, target: "/repo\u2028/.next" }] },
    { ready: [{ ...item, target: "/repo\u2029/.next" }] },
    { ready: [{ ...item, target: "/not-a-cache" }] },
    { ready: [{ ...item, target: "/tmp/../.next" }] },
    { held: [{ target: item.target, reason: "held" }] },
    { held: [{ ...snapshot.held[0], reason: "" }] },
    { receipts: [receipt, { ...receipt, id: id.toLowerCase() }] },
    { receipts: [{ ...receipt, date: future }] },
    { receipts: [{ ...receipt, results: [result, result] }] },
    {
      receipts: [{ ...receipt, results: [{ ...result, status: "approved" }] }],
    },
    { receipts: [{ ...receipt, results: [] }] },
  ])
    assert.throws(() =>
      snapshotResult({ ...snapshot, ...invalid }, Date.now()),
    );
  for (const data of [
    "{invalid",
    JSON.stringify(snapshot).replace(
      '"freeBytes":',
      '"freeBytes":1,"freeBytes":',
    ),
  ]) {
    write(data);
    assert.deepEqual(run(2, "status"), {
      schemaVersion: 1,
      status: "unavailable",
      reason: "invalid",
    });
  }
});

test("public or linked files and directories are rejected", (t) => {
  const { home, file, folder, write, run } = fixture(t);
  write();
  const invalid = (path = file) =>
    assert.equal(run(2, "status", "--snapshot", path).reason, "invalid");
  chmodSync(file, 0o644);
  invalid();
  chmodSync(file, 0o600);
  chmodSync(folder, 0o755);
  invalid();
  chmodSync(folder, 0o700);
  symlinkSync(file, join(folder, "link"));
  invalid(join(folder, "link"));
  symlinkSync(folder, join(home, "link"));
  invalid(join(home, "link/status.json"));
  linkSync(file, join(folder, "copy"));
  invalid();
});

test("strict commands reject extra options, approvals, missing or duplicate IDs", (t) => {
  const { file, write, run } = fixture(t);
  write();
  for (const args of [
    ["status", "--id", id],
    ["status", "--"],
    ["status", "apply"],
    ["status", "--snapshot", ""],
    ["status", "--snapshot", file, "--snapshot", file],
    ["status", "--target", file],
    ["receipt"],
    ["receipt", "--id", "bad-id"],
    ["receipt", "--id", id, "--id", id],
    ["receipt", "--id", id, "--approve"],
    ["receipt", "--id", id, "--report", file],
  ])
    assert.deepEqual(run(1, ...args), {
      schemaVersion: 1,
      status: "unavailable",
      reason: "invalidArguments",
    });
});
