import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { readFileSync, readdirSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import process from "node:process";
import { DatabaseSync } from "node:sqlite";
import { test } from "node:test";
import { fileURLToPath, URL } from "node:url";
import {
  configFingerprint,
  resolveConfig,
} from "../dist/maintenance/config.js";
import { fixture } from "./cache-fixture.mjs";

function save(f, options, protectedPaths = []) {
  const project = { path: join(f.env.HOME, "repo"), ...options };
  const data = JSON.stringify({ repositories: [project], protectedPaths });
  writeFileSync(f.configPath, data);
  return data;
}

function daily(f, label) {
  // A separate destination per event avoids reusing an already published day.
  const folder = join(f.env.HOME, label);
  const entry = fileURLToPath(new URL("../daily.mjs", import.meta.url));
  execFileSync(
    process.execPath,
    [entry, "--config", f.configPath, "--report-dir", folder],
    { env: f.env, stdio: "pipe" },
  );
  const files = readdirSync(folder);
  assert.equal(files.length, 1);
  return JSON.parse(readFileSync(join(folder, files[0]), "utf8"));
}

function row(plan, path) {
  const found = plan.entries.find((entry) => entry.target === path);
  assert.ok(found, "Expected a report entry for the registered checkout");
  return found;
}

function held(plan, path, reason) {
  const item = row(plan, path);
  assert.equal(item.decision, "hold");
  assert.deepEqual(item.reasons, [reason]);
  assert.equal(item.lastActivityAt, null);
  assert.ok(!plan.entries.some((entry) => entry.target.startsWith(path + "/")));
}

test("all mode follows later Git registrations and removals without editing scope", (t) => {
  const f = fixture(t, "separate");
  const parent = join(f.env.HOME, "usual folder");
  const inside = join(parent, "new");
  const outside = join(f.env.HOME, "trailing space ");
  const second = join(f.env.HOME, "second project");
  const saved = save(
    f,
    {
      worktreeMode: "all",
      worktreeRoots: [parent],
      excludedWorktrees: [f.path],
    },
    [second],
  );
  const initial = f.scan();
  assert.ok(!initial.entries.some((entry) => entry.target === outside));
  for (const path of [inside, outside]) {
    f.git("worktree", "add", "--detach", path);
  }
  for (const plan of [f.scan(), daily(f, "added")]) {
    assert.deepEqual(plan.issues, []);
    held(plan, join(f.env.HOME, "repo"), "Primary worktree");
    held(plan, f.path, "Excluded worktree");
    held(plan, second, "Protected path");
    for (const path of [inside, outside]) {
      assert.ok(row(plan, path).lastActivityAt);
      assert.equal(row(plan, path).decision, "hold");
    }
    assert.deepEqual(plan.reviewPolicy, initial.reviewPolicy);
  }
  f.git("worktree", "remove", outside);
  for (const plan of [f.scan(), daily(f, "removed")]) {
    assert.ok(!plan.entries.some((entry) => entry.target === outside));
    assert.ok(row(plan, inside).lastActivityAt);
    held(plan, f.path, "Excluded worktree");
  }
  assert.equal(readFileSync(f.configPath, "utf8"), saved);
});

function incomplete(f) {
  const result = spawnSync(
    process.execPath,
    [f.args[0], "plan", "--json", "--config", f.configPath],
    { env: f.env, encoding: "utf8" },
  );
  assert.equal(result.status, 2);
  const plan = JSON.parse(result.stdout);
  return plan;
}

test("duplicate paths cannot override an exclusion with a second inventory", () => {
  const first = {
    path: "/repo",
    worktreeMode: "all",
    excludedWorktrees: ["/linked"],
  };
  const second = {
    path: "/repo/",
    worktreeMode: "selected",
    selectedWorktrees: ["/linked"],
  };
  assert.throws(
    () => resolveConfig({ repositories: [first, second] }),
    /Duplicate repository/,
  );
});

test("all mode rejects a configured path replaced with another repo's linked checkout", (t) => {
  const f = fixture(t, "separate");
  const configured = join(f.env.HOME, "configured");
  f.git("init", configured);
  writeFileSync(
    f.configPath,
    JSON.stringify({
      repositories: [
        { path: configured, worktreeMode: "all", worktreeRoots: [] },
      ],
    }),
  );
  renameSync(configured, join(f.env.HOME, "moved"));
  f.git("worktree", "add", "--detach", configured);
  const plan = incomplete(f);
  assert.deepEqual(plan.issues, [
    "Git inventory unavailable for " + configured,
  ]);
  assert.deepEqual(plan.entries, []);
});

test("swapped linked checkouts of the same repo do not supply cache approvals", (t) => {
  const f = fixture(t, "separate");
  const other = join(f.env.HOME, "second project");
  const temporary = join(f.env.HOME, "swap");
  save(f, { worktreeMode: "all", worktreeRoots: [] });
  renameSync(f.path, temporary);
  renameSync(other, f.path);
  renameSync(temporary, other);
  const plan = incomplete(f);
  assert.equal(plan.issues.length, 2);
  for (const path of [f.path, other]) held(plan, path, "Inspection incomplete");
});

test("a stale registration cannot expand scope into a replacement repository", (t) => {
  const f = fixture(t, "separate");
  save(f, { worktreeMode: "all", worktreeRoots: [] });
  renameSync(f.path, join(f.env.HOME, "original checkout"));
  f.git("init", f.path);
  const plan = incomplete(f);
  assert.equal(plan.issues.length, 1);
  held(plan, f.path, "Inspection incomplete");
});

test("individual selections match exact paths and exclusions override each mode", (t) => {
  const f = fixture(t, "separate");
  const second = join(f.env.HOME, "second project");
  const selected = {
    worktreeMode: "selected",
    worktreeRoots: [f.env.HOME],
    selectedWorktrees: [f.path, f.env.HOME],
  };
  save(f, selected);
  const plan = f.scan();
  assert.ok(row(plan, f.target).approval);
  held(plan, second, "Worktree not selected");
  for (const worktreeMode of ["folders", "selected", "all"]) {
    save(f, { ...selected, worktreeMode, excludedWorktrees: [f.path] });
    held(f.scan(), f.path, "Excluded worktree");
  }
  save(f, { worktreeMode: "selected", selectedWorktrees: [] });
  held(f.scan(), f.path, "Worktree not selected");
});

test("legacy folder rules retain their fingerprint and malformed modes fail closed", () => {
  const path = "/fixture/repo";
  const resolve = (options) =>
    resolveConfig({ repositories: [{ path, ...options }] });
  const old = resolve({});
  const canonical = { path, worktreeRoots: [path], publishedRef: null };
  const fingerprint = configFingerprint({ ...old, repositories: [canonical] });
  assert.equal(configFingerprint(old), fingerprint);
  const all = resolve({ worktreeMode: "all" });
  assert.notEqual(configFingerprint(all), fingerprint);
  assert.notEqual(
    configFingerprint(
      resolve({ worktreeMode: "all", excludedWorktrees: ["/fixture/tree"] }),
    ),
    configFingerprint(all),
  );
  for (const option of [
    { worktreeMode: null },
    { worktreeMode: "everything" },
    { worktreeMode: "all", excludedWorktrees: ["relative"] },
    { worktreeMode: "all", excludedWorktrees: null },
    { worktreeMode: "selected", selectedWorktrees: [false] },
    { worktreeMode: "selected", selectedWorktrees: "/fixture/tree" },
  ])
    assert.throws(() => resolve(option));
});

function idle(f, item, engine) {
  const directory = new URL("../dist/maintenance/", import.meta.url);
  const code = `
    import { readFileSync } from "node:fs";
    import { stillIdle } from ${JSON.stringify(new URL("checkout-idle.js", directory).href)};
    import { loadConfig } from ${JSON.stringify(new URL("config.js", directory).href)};
    import { command } from ${JSON.stringify(new URL("system.js", directory).href)};
    const {configPath, item, engine} = JSON.parse(readFileSync(0, "utf8"));
    console.log(stillIdle(item, loadConfig(configPath), command, engine));
  `;
  return JSON.parse(
    execFileSync(process.execPath, ["--input-type=module", "--eval", code], {
      env: f.env,
      input: JSON.stringify({ configPath: f.configPath, item, engine }),
      encoding: "utf8",
      stdio: "pipe",
    }),
  );
}

test("a newly pinned chat outside saved folders blocks planning and the final idle check", (t) => {
  const f = fixture(t, "separate");
  const data = join(f.env.HOME, ".codex");
  const state = new DatabaseSync(join(data, "state_5.sqlite"));
  const history = new DatabaseSync(join(data, "thread_history_1.sqlite"));
  try {
    state.prepare("UPDATE threads SET cwd=? WHERE id='t'").run(f.target);
    history.exec("INSERT INTO thread_turns VALUES ('t','completed',1,2,1)");
  } finally {
    state.close();
    history.close();
  }
  save(f, { worktreeMode: "all", worktreeRoots: [] });
  const plan = f.scan();
  const item = row(plan, f.target);
  assert.ok(item.approval);
  const engine = plan.dockerHistory.engineId;
  assert.equal(idle(f, item, engine), true);

  writeFileSync(
    join(data, ".codex-global-state.json"),
    '{"pinned-thread-ids":["t"]}',
  );
  assert.equal(idle(f, item, engine), false);
  for (const worktreeMode of ["all", "selected"]) {
    save(f, { worktreeMode, worktreeRoots: [], selectedWorktrees: [f.path] });
    const heldItem = row(f.scan(), f.target);
    assert.equal(heldItem.decision, "hold");
    assert.match(heldItem.reasons.join(" "), /active or pinned chat/);
    assert.equal(heldItem.approval, undefined);
  }
});

test("a new worktree without an index holds only that registration", (t) => {
  const f = fixture(t, "separate");
  const next = join(f.env.HOME, "not populated");
  save(f, { worktreeMode: "all", worktreeRoots: [] });
  f.git("worktree", "add", "--detach", "--no-checkout", next);
  for (const plan of [f.scan(), daily(f, "unpopulated")]) {
    assert.deepEqual(plan.issues, []);
    held(plan, next, "Git registration evidence incomplete");
    assert.equal(row(plan, f.target).decision, "candidate");
  }
});

test("an orphan branch enters detailed inventory after its first commit", (t) => {
  const f = fixture(t, "separate");
  const next = join(f.env.HOME, "unborn");
  save(f, { worktreeMode: "all", worktreeRoots: [] });
  f.git("worktree", "add", "--detach", next);
  f.git("-C", next, "switch", "--orphan", "new-branch");
  for (const plan of [f.scan(), daily(f, "before-first-commit")]) {
    assert.deepEqual(plan.issues, []);
    held(plan, next, "Branch has no commits");
    assert.equal(row(plan, f.target).decision, "candidate");
  }
  f.git("-C", next, "commit", "--allow-empty", "-m", "First commit");
  for (const plan of [f.scan(), daily(f, "committed")]) {
    assert.deepEqual(plan.issues, []);
    assert.ok(row(plan, next).lastActivityAt);
  }
});
