import assert from "node:assert/strict";
import {
  mkdirSync,
  mkdtempSync,
  realpathSync,
  renameSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { writeArchive } from "./image-archive.mjs";
import { dayMs } from "../dist/maintenance/model.js";
import {
  readSnapshot,
  recheck,
  review,
  verificationScope,
} from "../dist/maintenance/review.js";
import { verify } from "../dist/maintenance/verify.js";
import { identity } from "../dist/maintenance/identity.js";

const now = Date.parse("2026-12-26T18:00:00Z");
const container = "a".repeat(64);
const image = "sha256:" + "b".repeat(64);
const heldContainer = "e".repeat(64);
const referenced = "sha256:" + "c".repeat(64);

function imageHistory(stamp) {
  return {
    observedAt: stamp,
    engineId: "fixture-engine",
    objects: [
      {
        kind: "image",
        id: image,
        state: "unreferenced",
        review: true,
        since: new Date(now - 30 * dayMs).toISOString(),
      },
      {
        kind: "image",
        id: referenced,
        state: "referenced",
        review: false,
        since: stamp,
      },
      ...[container, heldContainer].map((id) => ({
        id,
        kind: "container",
        state: "exited",
        image: referenced,
      })),
    ],
  };
}

const disposable = {
  target: `/job (${container})`,
  resource: "container",
  decision: "candidate",
  action: "remove",
  reasons: [],
};

function fixture(t) {
  const base = realpathSync(mkdtempSync(join(tmpdir(), "storage-review-")));
  t.after(() => rmSync(base, { recursive: true, force: true }));
  const file = join(base, "plan.json");
  const project = join(base, "project");
  mkdirSync(join(project, ".git"), { recursive: true });
  const worktree = join(base, "linked");
  const cache = join(worktree, ".next");
  const stamp = new Date(now).toISOString();
  const generation = {
    target: cache,
    project,
    resource: "generated-output",
    decision: "candidate",
    action: "remove",
    reasons: [],
    approval: { root: worktree },
  };
  const checkout = {
    target: worktree,
    project,
    resource: "worktree",
    decision: "candidate",
    action: "remove",
    reasons: [],
    worktreeIdentity: {
      head: "head",
      rootId: "inode",
      projectId: `${identity(project)}/${identity(join(project, ".git"))}`,
      fingerprint: "files",
    },
  };
  const plan = {
    mode: "plan",
    schemaVersion: 2,
    observedAt: stamp,
    issues: [],
    disk: { freeBytes: 1 },
    activity: { available: true },
    reviewPolicy: { configFingerprint: "d".repeat(64), liveCodex: true },
    entries: [
      generation,
      checkout,
      disposable,
      {
        resource: "container",
        decision: "hold",
        action: "remove",
        target: "/held (" + heldContainer + ")",
        reasons: ["Container has mounts"],
      },
    ],
    dockerHistory: imageHistory(stamp),
  };
  writeFileSync(file, JSON.stringify(plan));
  writeArchive(base, plan.dockerHistory);
  return { base, file, project, worktree, cache, plan };
}

test("review lists exact targets, validates age and refuses incomplete reports", (t) => {
  const { file, project, worktree, plan } = fixture(t);
  assert.equal(review(file, "cache", now).batchArgv, undefined);
  assert.equal(review(file, "cache", now).requiresAppReview, true);
  assert.equal(review(file, "cache", now).targets[0].argv, undefined);
  assert.equal(review(file, "worktree", now).targets[0].target, worktree);
  assert.equal(review(file, "worktree", now).targets[0].project, project);
  const containers = review(file, "container", now);
  assert.equal(containers.targets[0].target, container);
  assert.equal(containers.targets[0].argv, undefined);
  assert.deepEqual(containers.holds, { "Container has mounts": 1 });
  const images = review(file, "image", now);
  assert.equal(images.targets[0].target, image);
  assert.equal(images.holds.referenced, 1);
  assert.throws(() => review(file, "cache", now + dayMs + 1), /last 24 hours/);
  plan.issues.push("Docker inventory unavailable");
  writeFileSync(file, JSON.stringify(plan));
  assert.throws(() => review(file, "worktree", now), /complete version 2/);
});

test("recheck emits a command only for a newer matching snapshot", (t) => {
  const { file, project, worktree, plan } = fixture(t);
  assert.throws(
    () => recheck(readSnapshot(file), plan, "worktree", worktree, now),
    /newer plan/,
  );
  plan.observedAt = new Date(now + 1000).toISOString();
  plan.dockerHistory.observedAt = plan.observedAt;
  assert.deepEqual(
    recheck(readSnapshot(file), plan, "worktree", worktree, now + 2000).argv,
    ["git", "-C", project, "worktree", "remove", "--", worktree],
  );
  assert.deepEqual(
    recheck(readSnapshot(file), plan, "container", container, now + 2000).argv,
    ["docker", "--context", "orbstack", "container", "rm", container],
  );
  assert.throws(
    () => recheck(readSnapshot(file), plan, "image", image, now + 2000),
    /review-only/,
  );
  plan.entries[1].worktreeIdentity.rootId = "replacement";
  assert.throws(
    () => recheck(readSnapshot(file), plan, "worktree", worktree, now + 2000),
    /candidate changed/i,
  );
  plan.dockerHistory.objects[0].state = "referenced";
  assert.throws(
    () => recheck(readSnapshot(file), plan, "image", image, now + 2000),
    /review-only/,
  );
});

test("recheck rejects expired approvals and changes to the activity source or Docker engine", (t) => {
  const { file, worktree, plan } = fixture(t);
  assert.throws(
    () =>
      recheck(readSnapshot(file), plan, "worktree", worktree, now + dayMs + 1),
    /last 24 hours/,
  );
  plan.observedAt = new Date(now + 1000).toISOString();
  plan.dockerHistory.observedAt = plan.observedAt;
  plan.reviewPolicy.liveCodex = false;
  assert.throws(
    () => recheck(readSnapshot(file), plan, "worktree", worktree, now + 2000),
    /live Codex/,
  );
  plan.dockerHistory.engineId = "other-engine";
  assert.throws(
    () => recheck(readSnapshot(file), plan, "container", container, now + 2000),
    /same configuration and local Docker engine/,
  );
});

test("verification requires removal from both the filesystem and the Git registry", (t) => {
  const { base, file, project, worktree, cache } = fixture(t);
  mkdirSync(cache, { recursive: true });
  const config = { diskPath: base };
  const status = (bucket, run) =>
    verify(
      verificationScope(readSnapshot(file), bucket).targets,
      config,
      run,
      now,
    ).results[0].status;
  const git = (registered) => (name, args) => {
    assert.equal(name, "git");
    if (args.includes("--git-common-dir"))
      return { status: 0, output: join(project, ".git") };
    if (args.includes("rev-parse")) return { status: 0, output: project };
    return {
      status: 0,
      output:
        `worktree ${project}\0\0` +
        (registered ? `worktree ${worktree}\0\0` : ""),
    };
  };
  assert.equal(status("cache", git(true)), "present");
  rmSync(cache, { recursive: true });
  assert.equal(status("cache", git(true)), "verified");
  rmSync(dirname(cache), { recursive: true });
  assert.equal(status("cache", git(true)), "unverified");
  assert.equal(status("worktree", git(true)), "present");
  assert.equal(status("worktree", git(false)), "verified");
  assert.equal(
    status("worktree", () => ({ status: 1, output: "" })),
    "unverified",
  );
  renameSync(join(project, ".git"), join(project, ".git-old"));
  mkdirSync(join(project, ".git"));
  assert.equal(status("worktree", git(false)), "unverified");
});

test("Docker verification reports unavailable instead of absent if the engine cannot be read", (t) => {
  const { base, file } = fixture(t);
  const { targets, engine } = verificationScope(
    readSnapshot(file),
    "image",
    image,
    file,
  );
  const config = { orbStack: true, diskPath: base };
  const unavailable = () => ({ status: 1, output: "" });
  const result = verify(targets, config, unavailable, now, engine);
  assert.equal(result.results[0].status, "unverified");
  assert.match(result.issues[0], /Local OrbStack/);
});

test("Docker absence is verified only on the original healthy engine", (t) => {
  const { base, file } = fixture(t);
  const { targets, engine } = verificationScope(
    readSnapshot(file),
    "image",
    image,
    file,
  );
  const config = { orbStack: true, diskPath: base };
  const onEngine = (id) => (_program, args) => {
    const answers = {
      "context inspect": '"unix:///tmp/orbstack.sock"',
      "info --format": id,
      "container ls": "",
      "image ls": "",
      "system df": '{"Type":"Images","Size":"0B","Reclaimable":"0B"}',
    };
    const output = answers[args.slice(2, 4).join(" ")];
    assert.notEqual(output, undefined);
    return { status: 0, output };
  };
  assert.equal(
    verify(targets, config, onEngine("wrong-engine"), now, engine).results[0]
      .status,
    "unverified",
  );
  assert.equal(
    verify(targets, config, onEngine(engine), now, engine).results[0].status,
    "verified",
  );
});
