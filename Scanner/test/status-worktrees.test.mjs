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

test("checkout status rejects conflicting ready and unverified scopes in both directions", () => {
  const now = Date.now();
  const date = new Date(now).toISOString();
  const checkout = { resource: "worktree", target: "/fixture/topic" };
  const cache = { target: "/fixture/topic/.next" };
  const sibling = { target: "/fixture/topic-other/.next" };
  const make = (items, failed) => ({
    schemaVersion: 2,
    observedAt: date,
    freeBytes: 20000,
    ready: items.map((item) => ({
      ...item,
      estimatedBytes: 4096,
      idleDays: 7,
    })),
    held: [],
    receipts: failed
      ? [
          {
            id: "87046601-4635-415A-A69E-C39FD5032C70",
            date,
            results: [{ ...failed, status: "unverified", detail: "Changed" }],
          },
        ]
      : [],
  });
  for (const [first, second] of [
    [checkout, cache],
    [cache, checkout],
  ]) {
    assert.throws(() => snapshotResult(make([first], second), now));
    assert.throws(() => snapshotResult(make([first, second]), now));
  }
  const parent = make([checkout]);
  parent.held = [{ ...cache, reason: "Changed" }];
  assert.throws(() => snapshotResult(parent, now));
  const child = make([cache]);
  child.held = [{ ...checkout, reason: "Branch not published" }];
  assert.equal(snapshotResult(child, now).ready.length, 1);
  assert.equal(snapshotResult(make([checkout], sibling), now).ready.length, 1);
  assert.equal(snapshotResult(make([sibling, checkout]), now).ready.length, 2);
});

test("a checkout and its cache cannot share one receipt", () => {
  const now = Date.now();
  const date = new Date(now).toISOString();
  const id = "87046601-4635-415A-A69E-C39FD5032C70";
  const next = "82D3F30D-B637-40BD-8B24-73297BF85E23";
  const cache = {
    target: "/fixture/topic/.next",
    status: "removed",
    detail: null,
  };
  const checkout = { ...cache, resource: "worktree", target: "/fixture/topic" };
  const snapshot = {
    schemaVersion: 2,
    observedAt: null,
    freeBytes: null,
    ready: [],
    held: [],
    receipts: [
      { id, date, results: [cache] },
      { id: next, date, results: [checkout] },
    ],
  };
  assert.equal(snapshotResult(snapshot, now, id).status, "found");
  for (const results of [
    [cache, checkout],
    [checkout, cache],
  ]) {
    const invalid = { ...snapshot, receipts: [{ id, date, results }] };
    assert.throws(() => snapshotResult(invalid, now, id));
  }
});
