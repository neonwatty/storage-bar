import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { homedir } from "node:os";
import process from "node:process";
import { fixture, useDependencySample } from "./cache-fixture.mjs";

// The rehearsal may only review or change the two outputs it created.
export function prepareProjects() {
  const f = fixture(
    { after: (cleanup) => process.once("exit", cleanup) },
    useDependencySample() ? true : "separate",
  );
  Object.assign(process.env, f.env);
  assert.equal(homedir(), f.env.HOME);
  const original = JSON.parse(readFileSync(f.file, "utf8"));
  const created = new Map(
    original.entries
      .filter((row) => row.approval)
      .map((row) => [row.target, row.approval]),
  );
  const config = readFileSync(f.configPath);
  function checkInventory(entries) {
    assert.ok(readFileSync(f.configPath).equals(config));
    for (const { approval, target } of entries) {
      if (!approval) continue;
      const proof = created.get(target);
      assert.ok(proof);
      assert.equal(approval.targetId, proof.targetId);
      assert.equal(approval.rootId, proof.rootId);
    }
  }
  function checkTargets(targets) {
    assert.ok(readFileSync(f.configPath).equals(config));
    assert.ok(targets.every((path) => created.has(path)));
  }
  return [checkInventory, checkTargets];
}
