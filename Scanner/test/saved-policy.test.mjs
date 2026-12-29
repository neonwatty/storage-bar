import assert from "node:assert/strict";
import fs from "node:fs";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { loadConfig, resolveConfig } from "../dist/maintenance/config.js";
import { policySettings } from "../dist/maintenance/policy.js";
import { policyFixture } from "./policy-fixture.mjs";

const basic = { repositories: [], orbStack: false };
const original = {
  ...basic,
  worktreeDays: 21,
  warnFreeGB: 400,
  criticalFreeGB: 100,
  codexWorktreeRoots: ["/fixture/worktrees"],
  protectedPaths: ["/fixture/keep"],
};

test("only a saved copy consolidates the machine override", (t) => {
  assert.equal(resolveConfig(basic).worktreeDays, 30);
  assert.throws(() => resolveConfig(basic, "unknown"), /Unknown policy mode/);
  assert.equal(resolveConfig(original).worktreeDays, 21);
  for (const mode of ["pilot", "batches"]) {
    assert.equal(resolveConfig(original, mode).worktreeDays, 7);
    assert.throws(() => resolveConfig({ ...basic, generatedDays: 8 }, mode));
  }
  const store = policyFixture(t, original, "pilot");
  const before = store.read();
  assert.equal(before.schemaVersion, 1);
  assert.equal(before.imageReviewDays, 30);
  assert.equal(before.humanOrUnattributedDays, 14);
  assert.deepEqual(before.editable, {
    generatedDays: 7,
    worktreeDays: 7,
    stoppedDays: 7,
    protectedPaths: ["/fixture/keep"],
  });
  assert.equal(before.builtInProtectedPaths.length, 3);
  const edit = {
    generatedDays: 15,
    worktreeDays: 19,
    stoppedDays: 10,
    protectedPaths: [
      "/fixture/new/",
      "/fixture/new",
      ...before.builtInProtectedPaths,
    ],
  };
  const saved = store.save(before.configFingerprint, edit);
  assert.equal(saved.humanOrUnattributedDays, 15);
  assert.deepEqual(saved.editable, {
    ...edit,
    protectedPaths: ["/fixture/new"],
  });
  const raw = JSON.parse(fs.readFileSync(store.path, "utf8"));
  assert.deepEqual(raw, {
    ...original,
    ...saved.editable,
    policyRevision: raw.policyRevision,
  });
  for (const mode of ["standard", "pilot", "batches"]) {
    const config = loadConfig(store.path, mode);
    assert.deepEqual(policySettings(config), saved);
    assert.deepEqual(config.protectedPaths, [
      ...before.builtInProtectedPaths,
      "/fixture/new",
    ]);
  }
  const restored = store.save(saved.configFingerprint, before.editable);
  assert.deepEqual(restored.editable, before.editable);
  assert.notEqual(restored.configFingerprint, before.configFingerprint);
  assert.deepEqual(policySettings(loadConfig(store.path)), restored);
  assert.equal(original.worktreeDays, 21);
});

test("invalid rules and unsupported settings preserve the last usable policy", (t) => {
  const store = policyFixture(t, basic);
  const { editable, configFingerprint } = store.read();
  const bytes = fs.readFileSync(store.path);
  for (const change of [
    { generatedDays: 6 },
    { generatedDays: 8, worktreeDays: 7 },
    { worktreeDays: 6 },
    { worktreeDays: "12" },
    { stoppedDays: 0 },
    { stoppedDays: 1.5 },
    { generatedDays: NaN },
    { stoppedDays: Number.MAX_SAFE_INTEGER },
    { stoppedDays: null },
    { protectedPaths: null },
    { protectedPaths: "/fixture" },
    { protectedPaths: ["relative"] },
    { protectedPaths: ["/fixture\0"] },
    { protectedPaths: [null] },
    { protectedPaths: Array(1) },
    { imageReviewDays: 15 },
    { repositories: [] },
    { orbStack: true },
    { policyRevision: "v2" },
    { builtInProtectedPaths: [] },
  ]) {
    assert.throws(() =>
      store.save(configFingerprint, { ...editable, ...change }),
    );
    assert.deepEqual(fs.readFileSync(store.path), bytes);
  }
  assert.throws(() => store.save(configFingerprint, { generatedDays: 8 }));
  assert.equal(store.read().configFingerprint, configFingerprint);
  const raw = JSON.parse(bytes);
  for (const key of Object.keys(editable)) {
    const partial = { ...raw };
    delete partial[key];
    assert.throws(() => resolveConfig(partial), /Invalid saved policy/);
  }
  for (const policyRevision of [
    null,
    1,
    "",
    "v1:broken",
    raw.policyRevision.replace("v1:", "v2:"),
  ])
    assert.throws(
      () => resolveConfig({ ...raw, policyRevision }),
      /Invalid saved policy/,
    );
});

test("an interrupted write never replaces committed settings, and a stale editor loses", (t) => {
  const store = policyFixture(t, original);
  const { editable, configFingerprint } = store.read();
  const edit = { ...editable, stoppedDays: 11 };
  const bytes = fs.readFileSync(store.path);
  const write = fs.writeFileSync;
  t.mock.method(
    fs,
    "writeFileSync",
    (path, data, options) => {
      write(path, data.slice(0, 10), options);
    },
    { times: 1 },
  );
  assert.throws(() => store.save(configFingerprint, edit), /Incomplete/);
  assert.deepEqual(fs.readFileSync(store.path), bytes);
  const rename = fs.renameSync;
  t.mock.method(
    fs,
    "renameSync",
    () => {
      throw new Error("Interrupted");
    },
    { times: 1 },
  );
  assert.throws(() => store.save(configFingerprint, edit), /Interrupted/);
  assert.deepEqual(fs.readFileSync(store.path), bytes);
  const orphan = join(dirname(store.path), "abandoned.pending");
  fs.writeFileSync(orphan, "{", { mode: 0o600 });
  assert.deepEqual(policySettings(loadConfig(store.path)), store.read());
  t.mock.method(
    fs,
    "renameSync",
    (...args) => {
      assert.throws(
        () => store.save(configFingerprint, editable),
        /Inventory in use/,
      );
      rename(...args);
    },
    { times: 1 },
  );
  const saved = store.save(configFingerprint, edit);
  assert.throws(() => store.save(configFingerprint, editable), /Stale policy/);
  assert.deepEqual(store.read(), saved);
  assert.equal(fs.readFileSync(orphan, "utf8"), "{");
});

test("a private store refuses unsafe files, redirected writes and missing revisions", (t) => {
  const store = policyFixture(t, basic);
  const { editable, configFingerprint } = store.read();
  const save = () => store.save(configFingerprint, editable);
  const path = store.path;
  const peer = path + ".peer";
  const raw = fs.readFileSync(path);
  fs.chmodSync(dirname(path), 0o755);
  assert.throws(save, /Unsafe fixture directory/);
  fs.chmodSync(dirname(path), 0o700);
  fs.chmodSync(path, 0o644);
  assert.throws(save, /Unsafe fixture policy/);
  fs.chmodSync(path, 0o600);
  fs.linkSync(path, peer);
  assert.throws(save, /Unsafe fixture policy/);
  fs.unlinkSync(path);
  fs.symlinkSync(peer, path);
  assert.throws(save, /Unsafe fixture policy/);
  assert.deepEqual(fs.readFileSync(peer), raw);
  fs.unlinkSync(path);
  fs.writeFileSync(path, JSON.stringify(basic), { mode: 0o600 });
  assert.throws(save, /Missing policy revision/);
  fs.writeFileSync(path, "{");
  assert.throws(save, SyntaxError);
  fs.renameSync(peer, path);
  assert.equal(store.read().configFingerprint, configFingerprint);
});
