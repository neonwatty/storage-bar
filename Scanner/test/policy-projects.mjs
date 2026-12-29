import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import {
  chmodSync,
  lstatSync,
  readFileSync,
  realpathSync,
  writeFileSync,
} from "node:fs";
import { homedir } from "node:os";
import { basename, dirname, join } from "node:path";
import process from "node:process";
import { URL } from "node:url";

function digest(home) {
  const hash = createHash("sha256");
  for (const relative of [
    "docker",
    "lsof",
    "repo/.git/config",
    "fixture/.git",
    "second project/.git",
  ]) {
    const path = join(home, relative);
    assert.equal(realpathSync(path), path);
    assert.ok(lstatSync(path).isFile());
    hash.update(JSON.stringify(readFileSync(path, "utf8")));
  }
  return hash.digest("hex");
}

// Called once by the staging script. The binding becomes part of the worker
// signature. Existing projects and one policy survive later worker launches.
export async function stagePolicy(t) {
  const { fixture } = await import("./cache-fixture.mjs");
  const { resolveConfig } = await import("../dist/maintenance/config.js");
  const { policySettings, revisedPolicy } =
    await import("../dist/maintenance/policy.js");
  const f = fixture(t, "separate");
  const home = f.env.HOME;
  const raw = JSON.parse(readFileSync(f.configPath, "utf8"));
  const initial = policySettings(resolveConfig(raw, "batches"));
  const saved = revisedPolicy(
    raw,
    initial.configFingerprint,
    initial.editable,
    "batches",
  );
  chmodSync(dirname(f.configPath), 0o700);
  chmodSync(f.configPath, 0o600);
  writeFileSync(f.configPath, JSON.stringify(saved), { flush: true });
  const rows = JSON.parse(readFileSync(f.file, "utf8")).entries;
  const targets = rows
    .filter((row) => row.approval)
    .map(({ target, approval }) => ({
      target,
      targetId: approval.targetId,
      rootId: approval.rootId,
    }));
  return { home, tools: digest(home), targets };
}

export async function prepareProjects(directory) {
  const binding = JSON.parse(
    readFileSync(new URL("./policy-binding.json", import.meta.url), "utf8"),
  );
  return connectPolicy(directory, binding);
}

export async function connectPolicy(directory, { home, tools, targets }) {
  assert.equal(dirname(home), directory);
  assert.match(basename(home), /^storage-apply-[A-Za-z0-9]{6}$/);
  assert.equal(realpathSync(home), home);
  const owner = lstatSync(home);
  assert.ok(
    owner.isDirectory() &&
      owner.uid === process.geteuid() &&
      (owner.mode & 0o777) === 0o700,
  );
  const root = join(home, ".config/engineering-managers");
  Object.assign(process.env, {
    HOME: home,
    PATH: home + ":/usr/bin:/bin",
    GIT_CONFIG_NOSYSTEM: "1",
    GIT_TERMINAL_PROMPT: "0",
    STORAGEBAR_SCAN_LOCK_DIRECTORY: join(root, "locks"),
  });
  assert.equal(homedir(), home);
  const { openFixture } = await import("./policy-fixture.mjs");
  const { defaultConfigPath, editableKeys } =
    await import("../dist/maintenance/config.js");
  const choices = targets.map((t) => t.target);
  const store = openFixture(root, (document) => {
    assert.equal(digest(home), tools);
    const fixed = { ...document };
    for (const key of [...editableKeys, "policyRevision"]) delete fixed[key];
    assert.deepEqual(fixed, {
      repositories: [{ path: join(home, "repo"), worktreeRoots: [home] }],
    });
    assert.ok(document.protectedPaths.every((p) => choices.includes(p)));
  });
  assert.equal(store.path, defaultConfigPath);
  const policy = {
    read: () => ({ ...store.read(), choices }),
    save: (expected, editable) => ({
      ...store.save(expected, editable),
      choices,
    }),
  };
  const inventory = (entries) => {
    policy.read();
    for (const { target, approval } of entries) {
      if (!approval) continue;
      const fixed = targets.find((row) => row.target === target);
      assert.equal(approval.targetId, fixed.targetId);
      assert.equal(approval.rootId, fixed.rootId);
    }
  };
  const selected = (paths) =>
    assert.ok(paths.every((p) => choices.includes(p)));
  return [inventory, selected, undefined, undefined, policy];
}
