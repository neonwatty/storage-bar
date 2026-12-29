import assert from "node:assert/strict";
import { test } from "node:test";
import { snapshotResult } from "../dist/maintenance/status.js";

const first = { resource: "container", target: "a".repeat(64) };
const second = { resource: "container", target: "b".repeat(64) };
const now = Date.now();
const date = new Date(now).toISOString();
const id = "91ff0a97-3512-456f-8372-27ce16bf33dc";
const ready = { ...first, estimatedBytes: null, idleDays: 7 };
const held = { ...second, reason: "Stop changed" };
const snapshot = {
  schemaVersion: 3,
  observedAt: date,
  freeBytes: 1024,
  ready: [ready],
  held: [held],
  receipts: [],
};

test("version 3 preserves full container IDs and unknown estimates", () => {
  const result = snapshotResult(snapshot, now);
  assert.equal(result.schemaVersion, 3);
  assert.deepEqual(result.ready, [ready]);
  assert.deepEqual(result.held, [held]);
  assert.throws(() => snapshotResult(snapshot, now - 1));
  assert.deepEqual(snapshotResult(snapshot, now + 86_400_001).ready, []);
  for (const schemaVersion of [1, 2]) {
    assert.throws(() => snapshotResult({ ...snapshot, schemaVersion }, now));
  }
});

test("reject ambiguous targets, unsupported actions and mixed-up estimates", () => {
  for (const invalid of [
    { target: first.target.slice(0, 12) },
    { target: first.target.toUpperCase() },
    { target: "/tmp/.next" },
    { target: "sha256:" + first.target },
    { target: second.target },
    { resource: "worktree" },
    { action: "stop" },
    { estimatedBytes: -1 },
    { resource: "worktree", target: "/fixture/checkout" },
  ]) {
    assert.throws(() =>
      snapshotResult({ ...snapshot, ready: [{ ...ready, ...invalid }] }, now),
    );
  }
  assert.throws(() =>
    snapshotResult(
      { ...snapshot, held: [{ ...held, target: "partial" }] },
      now,
    ),
  );
  assert.throws(() =>
    snapshotResult({ ...snapshot, ready: [], held: [] }, now),
  );
});

test("receipts preserve individual outcomes offline and reject conflicting ready IDs", () => {
  const receipt = {
    id,
    date,
    results: [
      { ...first, status: "removed", detail: null },
      {
        ...second,
        status: "held",
        detail: "Scan again to review this container",
      },
    ],
  };
  const offline = {
    ...snapshot,
    ready: [],
    held: [],
    observedAt: null,
    freeBytes: null,
    receipts: [receipt],
  };
  assert.deepEqual(snapshotResult(offline, now, id), {
    schemaVersion: 3,
    status: "found",
    receipt,
  });
  assert.equal(snapshotResult(offline, now).status, "unavailable");
  receipt.results[0] = {
    ...first,
    status: "unverified",
    detail: "Engine offline",
  };
  assert.throws(() =>
    snapshotResult({ ...snapshot, receipts: [receipt] }, now),
  );
  const heldAfterFailure = { ...first, reason: "Check previous attempt" };
  const recovered = {
    ...snapshot,
    ready: [],
    held: [heldAfterFailure],
    receipts: [receipt],
  };
  assert.deepEqual(snapshotResult(recovered, now).held, [heldAfterFailure]);
});

test("an alreadyRemoved reply cannot certify container absence", () => {
  const receipt = {
    id,
    date,
    results: [{ ...first, status: "alreadyRemoved", detail: null }],
  };
  const invalid = { ...snapshot, receipts: [receipt] };
  assert.throws(() => snapshotResult(invalid, now));
  assert.throws(() => snapshotResult({ ...invalid, ready: [] }, now, id));
});
