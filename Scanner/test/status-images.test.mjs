import assert from "node:assert/strict";
import { test } from "node:test";
import { snapshotResult } from "../dist/maintenance/status.js";

const now = Date.now();
const date = new Date(now).toISOString();
const id = "a9264d81-261d-4edc-9ff0-dc423eebc8b8";
const tags = ["fixture:alias", "fixture:base"];
const target = "sha256:" + "a".repeat(64);
const digests = ["example.test/library/fixture@sha256:" + "b".repeat(64)];
const image = { resource: "image", target, tags, digests };
const ready = { ...image, estimatedBytes: null, idleDays: 30 };
const held = {
  resource: "image",
  target: "sha256:" + "c".repeat(64),
  reason: "Referenced by a container",
};
const snapshot = {
  schemaVersion: 4,
  observedAt: date,
  freeBytes: 1024,
  ready: [ready],
  held: [held],
  receipts: [],
};

function withResult(result) {
  return {
    ...snapshot,
    ready: [],
    held: [],
    receipts: [{ id, date, results: [result] }],
  };
}

test("image inventory keeps exact references and unknown reclaim alongside older resources", () => {
  const container = {
    resource: "container",
    target: "d".repeat(64),
    estimatedBytes: null,
    idleDays: 7,
  };
  const checkout = {
    resource: "worktree",
    target: "/tmp/fixture",
    estimatedBytes: 1024,
    idleDays: 8,
  };
  const input = { ...snapshot, ready: [ready, container, checkout] };
  const result = snapshotResult(input, now);
  assert.equal(result.schemaVersion, 4);
  assert.deepEqual(result.ready, input.ready);
  assert.deepEqual(result.held, [held]);
  assert.deepEqual(snapshotResult({ ...snapshot, ready: [] }, now).held, [
    held,
  ]);
  for (const schemaVersion of [1, 2, 3]) {
    assert.throws(() => snapshotResult({ ...snapshot, schemaVersion }, now));
  }
  assert.throws(() =>
    snapshotResult({ ...snapshot, held: [], ready: [container] }, now),
  );
  assert.throws(() =>
    snapshotResult({ ...snapshot, held: [{ ...held, tags }] }, now),
  );
  assert.throws(() =>
    snapshotResult({ ...snapshot, held: [{ ...held, target }] }, now),
  );
  assert.throws(() =>
    snapshotResult({ ...snapshot, ready: [{ ...container, tags }] }, now),
  );
});

test("invalid image IDs and ambiguous or missing references fail in both Ready and History", () => {
  for (const invalid of [
    { target: target.slice(0, -1) },
    { target: target.slice(7) },
    { target: target.toUpperCase() },
    { target: "/tmp/.next" },
    { tags: undefined },
    { tags: [] },
    { tags: [tags[0], tags[0]] },
    { tags: ["fixture"] },
    { tags: ["fixture:two words"] },
    { tags: ["fixture:base\n"] },
    { tags: digests },
    { digests: [digests[0], digests[0]] },
    { digests: [target] },
    { digests: ["fixture@" + target.slice(0, -1)] },
    { digests: ["fixture\u202e@" + target] },
    { digests: null },
  ]) {
    assert.throws(() =>
      snapshotResult({ ...snapshot, ready: [{ ...ready, ...invalid }] }, now),
    );
    const result = { ...image, status: "removed", detail: null, ...invalid };
    assert.throws(() => snapshotResult(withResult(result), now, id));
  }
  for (const estimatedBytes of [0, 1_000, undefined]) {
    assert.throws(() =>
      snapshotResult(
        { ...snapshot, ready: [{ ...ready, estimatedBytes }] },
        now,
      ),
    );
  }
});

test("image receipts preserve partial changes offline and never imply already gone", () => {
  for (const [status, detail] of [
    ["removed", null],
    ["held", "Requires force"],
    ["unverified", "Partial tag removal"],
    ["notRun", "Cancelled"],
    ["failed", "Worker unavailable"],
  ]) {
    const value = withResult({ ...image, digests: [], status, detail });
    const offline = { ...value, observedAt: null, freeBytes: null };
    assert.deepEqual(snapshotResult(offline, now, id), {
      schemaVersion: 4,
      status: "found",
      receipt: value.receipts[0],
    });
  }
  assert.throws(() =>
    snapshotResult(
      withResult({ ...image, status: "alreadyRemoved", detail: null }),
      now,
      id,
    ),
  );
  const partial = withResult({
    ...image,
    status: "unverified",
    detail: "Lost reply",
  });
  assert.throws(() => snapshotResult({ ...partial, ready: [ready] }, now));
  const blocked = { ...held, target, reason: "Check previous attempt" };
  assert.deepEqual(snapshotResult({ ...partial, held: [blocked] }, now).held, [
    blocked,
  ]);
});

test("distinct ready images cannot claim the same tag or repository digest", () => {
  const sibling = {
    ...ready,
    target: "sha256:" + "d".repeat(64),
    tags: ["fixture:sibling"],
    digests: [],
  };
  const pair = (other) =>
    snapshotResult({ ...snapshot, ready: [ready, other] }, now);
  assert.deepEqual(pair(sibling).ready, [ready, sibling]);
  assert.throws(() => pair({ ...sibling, tags: [tags[1]] }));
  assert.throws(() => pair({ ...sibling, digests }));
});

test("an image cannot share one receipt with a container or another image", () => {
  for (const extra of [
    { resource: "container", target: "d".repeat(64) },
    {
      ...image,
      target: "sha256:" + "d".repeat(64),
      tags: ["fixture:sibling"],
      digests: [],
    },
  ]) {
    const removed = { status: "removed", detail: null };
    const input = withResult({ ...image, ...removed });
    input.receipts[0].results.push({ ...extra, ...removed });
    assert.throws(() => snapshotResult(input, now, id));
  }
});
