import assert from "node:assert/strict";
import { join } from "node:path";
import { test } from "node:test";
import { dayMs } from "../dist/maintenance/model.js";
import { snapshotResult } from "../dist/maintenance/status.js";
import { fixture, partialReceipt, record } from "./proposal-fixture.mjs";

const now = Date.now();
const observedAt = new Date(now - 60_000).toISOString();
const id = "aba31030-c0cb-4d94-adf6-412bf82feab6";
const observation = "78C3AC7A-A029-4D31-8A37-986F84D1F819";
const review = {
  observationID: observation,
  policyFingerprint: "f".repeat(64),
  engine: "test-engine",
};

function snapshot(candidates) {
  return {
    schemaVersion: 5,
    observedAt,
    freeBytes: 4096,
    review,
    candidates,
    held: [],
    receipts: [],
  };
}

function folders(root) {
  const path = join(root, "second project");
  const generated = {
    resource: "generated-output",
    estimatedBytes: 512,
    idleDays: 14,
  };
  const child = { ...generated, target: join(path, ".next") };
  const other = { ...generated, target: join(root, "elsewhere/node_modules") };
  const whole = {
    resource: "worktree",
    target: path,
    covered: [child.target],
    estimatedBytes: 1024,
    idleDays: 30,
  };
  return { child, other, whole, file: snapshot([child, other, whole]) };
}

const propose = ["propose", "--observation", observation];

test("CLI projects exact alternatives and partial receipts without changing state", (t) => {
  const { home, run, write } = fixture(t);
  const { child, other, whole, file } = folders(home);
  file.receipts.push(partialReceipt(home, id, observedAt));
  write(file);
  const state = record(home, child, other, id);
  const before = state();
  const status = run(0, "status");
  assert.deepEqual(status.ready, [other, whole]);
  assert.deepEqual(status.review, { ...review, candidates: file.candidates });
  assert.equal(status.readyCount, 2);
  assert.deepEqual(run(0, "receipt", "--id", id).receipt, file.receipts[0]);
  assert.deepEqual(run(0, ...propose, "--target", whole.target), {
    schemaVersion: 1,
    status: "proposed",
    observedAt,
    ...review,
    selection: [{ ...whole, expectedEffect: "removeLinkedCheckoutKeepBranch" }],
  });
  assert.deepEqual(
    run(0, ...propose, "--target", child.target, "--target", other.target)
      .selection,
    [
      { ...child, expectedEffect: "removeGeneratedOutput" },
      { ...other, expectedEffect: "removeDependenciesRequireReinstall" },
    ],
  );
  for (const targets of [
    [child, whole],
    [whole, other],
    [other, other],
    [{ target: home }],
  ]) {
    const result = run(
      2,
      ...propose,
      ...targets.flatMap((row) => ["--target", row.target]),
    );
    assert.equal(result.reason, "invalidSelection");
    assert.equal(result.selection, undefined);
  }
  assert.deepEqual(state(), before);
});

test("propose accepts only read-only options and the exact observed selection", (t) => {
  const { home, path, run, write } = fixture(t);
  const { child, file } = folders(home);
  const args = [...propose, "--target", child.target];
  assert.equal(run(2, ...args).reason, "missing");
  write(file);
  for (const invalid of [
    propose,
    ["propose", "--target", child.target],
    [...args, "--observation", observation],
    [...args, "--approve"],
    [...args, "--id", id],
    [...args, "--snapshot", path],
    [...args, "--target", ""],
    [...args, "--execute"],
    [...args, "--clock", "0"],
    ["status", "--observation", observation],
  ])
    assert.equal(run(1, ...invalid).reason, "invalidArguments");
  write({ ...file, review: { ...review, observationID: id } });
  assert.equal(run(2, ...args).reason, "observationChanged");
  write({
    ...file,
    candidates: [],
    held: [
      { resource: child.resource, target: child.target, reason: "Active" },
    ],
  });
  assert.equal(run(2, ...args).reason, "invalidSelection");
  write({
    ...file,
    review: null,
    freeBytes: null,
    observedAt: null,
    candidates: [],
  });
  assert.equal(run(2, ...args).reason, "incomplete");
  const legacy = {
    schemaVersion: 1,
    observedAt,
    freeBytes: 10,
    ready: [],
    held: [],
    receipts: [],
  };
  write(legacy);
  assert.equal(run(2, ...args).reason, "unsupported");
});

test("no stale, ambiguous, or overlapping review can yield a proposal", () => {
  const { whole, other, child, file } = folders("/fixtures");
  const request = { observation, targets: [whole.target] };
  const uncertain = {
    resource: "generated-output",
    target: join(whole.target, "old/.next"),
    status: "unverified",
    detail: "Lost reply",
  };
  const boundary = Date.parse(observedAt) + dayMs;
  assert.equal(snapshotResult(file, boundary, request).status, "proposed");
  assert.equal(snapshotResult(file, boundary + 1, request).reason, "stale");
  assert.equal(snapshotResult(file, boundary + 1).review, undefined);
  for (const invalid of [
    { review: null },
    { review: { ...review, token: id } },
    { review: { ...review, policyFingerprint: "bad" } },
    { review: { ...review, engine: "" } },
    { review: { ...review, observationID: 1 } },
    { candidates: [{ ...child, approved: true }] },
    { candidates: [{ ...other, resource: "unknown" }] },
    { candidates: [whole] },
    { candidates: [child, { ...whole, covered: [] }] },
    { candidates: [{ ...whole, covered: [other.target] }, other] },
    {
      candidates: [child, { ...whole, covered: [child.target, child.target] }],
    },
    {
      held: [
        {
          resource: "generated-output",
          target: join(whole.target, ".next-local"),
          reason: "Busy",
        },
      ],
    },
    { receipts: [{ id, date: observedAt, results: [uncertain] }] },
  ])
    assert.throws(() => snapshotResult({ ...file, ...invalid }, now, request));
});

test("covered outputs can be siblings but cannot contain one another", () => {
  const { child, whole } = folders("/fixtures");
  const select = (target) => {
    const targets = [child.target, target];
    const rows = [child, { ...child, target }, { ...whole, covered: targets }];
    return snapshotResult(snapshot(rows), now, { observation, targets });
  };
  assert.equal(select(join(whole.target, "node_modules")).status, "proposed");
  assert.throws(() => select(join(child.target, "node_modules")));
});

const image = {
  resource: "image",
  target: "sha256:" + "a".repeat(64),
  estimatedBytes: null,
  idleDays: 30,
  tags: ["fixture:base", "fixture:alias"],
  digests: ["fixture@sha256:" + "b".repeat(64)],
};
const container = {
  resource: "container",
  target: "d".repeat(64),
  estimatedBytes: null,
  idleDays: 7,
  name: "/fixture",
};

test("container and standalone image proposals preserve identities and every reference", () => {
  const file = snapshot([container, image]);
  const select = (...targets) =>
    snapshotResult(file, now, { observation, targets });
  assert.deepEqual(select(container.target).selection, [
    { ...container, expectedEffect: "removeStoppedContainerKeepImage" },
  ]);
  assert.deepEqual(select(image.target).selection, [
    { ...image, expectedEffect: "removeImageAndReferences" },
  ]);
  assert.equal(
    select(container.target, image.target).reason,
    "invalidSelection",
  );
  assert.equal(
    select(container.target.slice(0, 12)).reason,
    "invalidSelection",
  );
  for (const invalid of [
    [image, { ...image, target: "sha256:" + "e".repeat(64) }],
    [{ ...image, digests: undefined }],
    [{ ...container, name: "bad" }],
    [container, folders("/fixture").child],
  ])
    assert.throws(() => snapshotResult(snapshot(invalid), now));
});

test("signed engine rehearsals use their projected time only on explicit reads", (t) => {
  const { run, write } = fixture(t);
  const offset = 31 * dayMs;
  const date = new Date(now + offset - 60_000).toISOString();
  const file = {
    ...snapshot([image]),
    observedAt: date,
    fixtureOffsetMilliseconds: offset,
  };
  write(file);
  assert.throws(() => snapshotResult(file, now));
  assert.equal(run(0, "status").fixtureOffsetMilliseconds, offset);
  assert.equal(run(0, ...propose, "--target", image.target).observedAt, date);
  assert.equal(
    snapshotResult(file, now + dayMs, undefined, true).status,
    "stale",
  );
  for (const invalid of [
    { fixtureOffsetMilliseconds: 46 * dayMs },
    { fixtureOffsetMilliseconds: -1 },
    { candidates: [folders("/fixture").child] },
  ]) {
    write({ ...file, ...invalid });
    assert.equal(run(2, "status").reason, "invalid");
  }
});

test("offline fixture keeps prior image results when the clock resets on relaunch", () => {
  const result = {
    resource: image.resource,
    target: image.target,
    tags: image.tags,
    digests: image.digests,
    status: "unverified",
    detail: "Check remaining tags",
  };
  const receipt = {
    id,
    date: new Date(now + 31 * dayMs).toISOString(),
    results: [result],
  };
  const offline = {
    ...snapshot([]),
    observedAt: null,
    freeBytes: null,
    review: null,
    receipts: [receipt],
  };
  const reset = { ...offline, fixtureOffsetMilliseconds: 0 };
  assert.deepEqual(snapshotResult(reset, now, id, true).receipt, receipt);
  assert.equal(
    snapshotResult(reset, now, { observation, targets: [image.target] }, true)
      .reason,
    "incomplete",
  );
  assert.throws(() => snapshotResult(offline, now, id, true));
  const online = { ...reset, observedAt, freeBytes: 100, review };
  assert.throws(() => snapshotResult(online, now, id, true));
  receipt.date = new Date(now + 45 * dayMs + 1).toISOString();
  assert.throws(() => snapshotResult(reset, now, id, true));
});
