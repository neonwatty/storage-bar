import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import process from "node:process";
import { URL } from "node:url";
import { fixture, useDependencySample } from "./cache-fixture.mjs";

// Only the signed fixture payload can opt in. The request carries paths,
// never the adapter list, project inventory or initial identities.
function layout() {
  const marker = new URL("./worktree-sample", import.meta.url);
  const dependencies = useDependencySample();
  if (!existsSync(marker)) return dependencies ? true : "separate";
  assert.ok(!dependencies && readFileSync(marker, "utf8") === "v1\n");
  return "worktrees";
}

export function prepareProjects() {
  const sample = layout();
  const f = fixture(
    {
      after: (cleanup) => {
        // Worktree rehearsals can contain held edits or interrupted staging.
        // Retain that private HOME for reconciliation across worker shutdown.
        if (sample !== "worktrees") process.once("exit", cleanup);
      },
    },
    sample,
  );
  Object.assign(process.env, f.env);
  assert.equal(homedir(), f.env.HOME);
  const original = JSON.parse(readFileSync(f.file, "utf8"));
  const created = new Map(
    original.entries
      .filter((row) => row.approval)
      .map((row) => [row.target, row.approval]),
  );
  const checkouts = new Map(
    original.entries
      .filter((row) => row.worktreeIdentity)
      .map((row) => [row.target, row.worktreeIdentity]),
  );
  const roots =
    sample === "worktrees" ? [f.path, join(f.env.HOME, "second project")] : [];
  assert.deepEqual([...checkouts.keys()], roots);
  const config = readFileSync(f.configPath);
  function checkInventory(entries) {
    assert.ok(readFileSync(f.configPath).equals(config));
    for (const { approval, target, worktreeIdentity } of entries) {
      if (worktreeIdentity)
        assert.deepEqual(worktreeIdentity, checkouts.get(target));
      if (!approval) continue;
      const proof = created.get(target);
      assert.ok(proof);
      assert.equal(approval.targetId, proof.targetId);
      assert.equal(approval.rootId, proof.rootId);
    }
  }
  function checkTargets(targets) {
    assert.ok(readFileSync(f.configPath).equals(config));
    assert.ok(
      targets.every((path) => created.has(path) || checkouts.has(path)),
    );
  }
  return [checkInventory, checkTargets, checkouts.size ? checkouts : undefined];
}
