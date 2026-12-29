import assert from "node:assert/strict";
import { test } from "node:test";
import { snapshotResult } from "../dist/maintenance/status.js";

test("checkout status preserves scope and refuses untyped or conflicting paths", () => {
  const now = Date.now();
  const date = new Date(now).toISOString();
  const id = "87046601-4635-415A-A69E-C39FD5032C70";
  const checkout = { resource: "worktree", target: "/fixture/topic" };
  const result = { ...checkout, status: "held", detail: "Changed" };
  const snapshot = {
    schemaVersion: 2,
    observedAt: date,
    freeBytes: 20000,
    ready: [{ ...checkout, estimatedBytes: 4096, idleDays: 7 }],
    held: [{ target: "/other/.next", reason: "Running" }],
    receipts: [{ id, date, results: [result] }],
  };
  assert.deepEqual(snapshotResult(snapshot, now).ready, snapshot.ready);
  assert.deepEqual(
    snapshotResult(snapshot, now, id).receipt,
    snapshot.receipts[0],
  );
  assert.throws(() => snapshotResult({ ...snapshot, schemaVersion: 1 }, now));
  for (const invalid of [
    { resource: "cache" },
    { target: "/" },
    { target: "/a/../b" },
    { resource: undefined },
  ]) {
    assert.throws(() =>
      snapshotResult(
        { ...snapshot, ready: [{ ...snapshot.ready[0], ...invalid }] },
        now,
      ),
    );
  }
  result.status = "unverified";
  assert.throws(() => snapshotResult(snapshot, now));
});
