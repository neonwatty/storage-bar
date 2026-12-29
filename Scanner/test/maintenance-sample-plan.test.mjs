import assert from "node:assert/strict";
import { copyFileSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { writeArchive } from "./image-archive.mjs";
import { join } from "node:path";
import { test } from "node:test";
import { dayMs } from "../dist/maintenance/model.js";
import { readSnapshot, review } from "../dist/maintenance/review.js";

const file = join(import.meta.dirname, "../../App/Preview/SamplePlan.json");
const plan = readSnapshot(file);
const observed = Date.parse(plan.observedAt);

test("Sample Data matches ordered scanner targets and estimates", (t) => {
  const folder = mkdtempSync(join(tmpdir(), "storage-sample-"));
  t.after(() => rmSync(folder, { recursive: true, force: true }));
  const sample = join(folder, "sample.json");
  copyFileSync(file, sample);
  writeArchive(folder, plan.dockerHistory);
  const caches = review(file, "cache", observed);
  const trees = review(file, "worktree", observed);
  const containers = review(file, "container", observed);
  const images = review(sample, "image", observed);
  const reviewed = [caches, trees, containers, images].flatMap(
    (result) => result.targets,
  );
  const candidates = plan.entries.filter((row) => row.decision === "candidate");
  assert.deepEqual(
    candidates.map((row) => row.sampleID),
    ["build", "local", "dependencies", "checkout", "smoke", "image"],
  );
  assert.deepEqual(
    reviewed.map(({ target, action, estimatedBytes }) => ({
      target,
      action,
      estimatedBytes,
    })),
    candidates.map(({ resource, target, action, estimatedBytes }) => ({
      target: resource === "container" ? "a".repeat(64) : target,
      action: resource === "image" ? "review" : action,
      estimatedBytes,
    })),
  );
  assert.deepEqual(
    caches.targets.map((row) => row.estimatedBytes),
    [8_400_000_000, 3_100_000_000, 6_900_000_000],
  );
  assert.equal(trees.targets[0].estimatedBytes, 12_800_000_000);
  assert.equal(containers.targets[0].estimatedBytes, 800_000_000);
  assert.equal(images.targets[0].estimatedBytes, null);
  assert.deepEqual(caches.holds, { "Build running": 1 });
  assert.deepEqual(trees.holds, { "Uncommitted changes": 1 });
  assert.deepEqual(containers.holds, { "Mounted data": 1 });
  assert.equal(images.holds.referenced, 1);
});

test("covered caches carry the reviewed checkout identity", () => {
  const [tree] = review(file, "worktree", observed).targets;
  const checkout = plan.entries.find((row) => row.target === tree.target);
  const proof = checkout.worktreeIdentity;
  assert.equal(proof.projectId, tree.projectId);
  const covered = plan.entries.filter(
    (row) => row.approval?.root === tree.target,
  );
  assert.deepEqual(
    covered.map((row) => row.sampleID),
    ["local", "dependencies"],
  );
  for (const { approval } of covered) {
    assert.equal(approval.rootId, proof.rootId);
    assert.equal(approval.head, proof.head);
    assert.equal(approval.fingerprint, proof.fingerprint);
  }
  assert.notEqual(covered[0].approval.targetId, covered[1].approval.targetId);
});

test("the sample is reviewable through exactly 24 hours", () => {
  for (const bucket of ["cache", "worktree", "container", "image"]) {
    const current = review(file, bucket, observed);
    assert.deepEqual(review(file, bucket, observed + dayMs), current);
    assert.throws(() => review(file, bucket, observed - 1), /last 24 hours/);
    assert.throws(
      () => review(file, bucket, observed + dayMs + 1),
      /last 24 hours/,
    );
  }
});
