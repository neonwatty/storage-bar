import { test } from "node:test";
import assert from "node:assert/strict";
import { renameSync, writeFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { join } from "node:path";
import process from "node:process";
import { fixture } from "./cache-fixture.mjs";
import { worktrees, commonGitDir } from "../dist/maintenance/git-inventory.js";
import { survivor } from "../dist/maintenance/worktree-evidence.js";

test("a stale folder registration cannot inspect a path excluded by its current owner", (t) => {
  const f = fixture(t, "separate");
  const g = fixture(t, "separate");
  const parked = join(f.env.HOME, "parked");
  renameSync(f.path, parked);
  g.git("worktree", "add", "--detach", f.path);
  renameSync(f.path, join(g.env.HOME, "moved"));
  renameSync(parked, f.path);
  const repositories = [
    { path: join(g.env.HOME, "repo"), worktreeRoots: [f.env.HOME] },
    {
      path: join(f.env.HOME, "repo"),
      worktreeMode: "all",
      excludedWorktrees: [f.path],
    },
  ];
  writeFileSync(f.configPath, JSON.stringify({ repositories }));
  const result = spawnSync(
    process.execPath,
    [f.args[0], "plan", "--json", "--config", f.configPath],
    { env: f.env, encoding: "utf8" },
  );
  const plan = JSON.parse(result.stdout);
  assert.ok(!plan.entries.some((e) => e.target.startsWith(f.path + "/")));
  assert.equal(result.status, 2);
  assert.equal(plan.issues.length, 1);
  assert.deepEqual(
    plan.entries.filter((e) => e.target === f.path).map((e) => e.reasons),
    [["Inspection incomplete"], ["Excluded worktree"]],
  );
});

test("survivor verification respects trailing spaces in the primary path", (t) => {
  const f = fixture(t, "separate");
  const project = join(f.env.HOME, "project ");
  f.git("clone", "--local", join(f.env.HOME, "repo"), project);
  const run = (program, args) => {
    const result = spawnSync(program, args, { env: f.env, encoding: "utf8" });
    return { status: result.status, output: result.stdout };
  };
  const [primary] = worktrees(run, project);
  assert.equal(primary.path, project);
  const proof = survivor(run, primary, commonGitDir(run, project));
  assert.equal(proof.path, project);
  assert.ok(proof.registration);
});
