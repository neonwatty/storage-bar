import process from "node:process";
import { URL } from "node:url";
import assert from "node:assert/strict";
import {
  mkdtempSync,
  realpathSync,
  mkdirSync,
  rmSync,
  writeFileSync,
  existsSync,
  utimesSync,
  symlinkSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { execFileSync, spawnSync, spawn } from "node:child_process";
import { test } from "node:test";
import { DatabaseSync } from "node:sqlite";
import { dayMs } from "../dist/maintenance/model.js";

const cli = fileURLToPath(
  new URL("../dist/maintenance/cli.js", import.meta.url),
);
function tools(base) {
  const config = join(base, ".config/engineering-managers");
  mkdirSync(config, { recursive: true });
  writeFileSync(
    join(config, "maintenance.json"),
    JSON.stringify({
      repositories: [{ path: join(base, "repo"), worktreeRoots: [base] }],
    }),
  );
  const data = join(base, ".codex");
  mkdirSync(join(data, "automations"), { recursive: true });
  writeFileSync(
    join(data, ".codex-global-state.json"),
    '{"pinned-thread-ids":[]}',
  );
  for (const [name, sql] of Object.entries({
    state_5:
      "CREATE TABLE threads(id,cwd,source,is_pinned,has_user_event,updated_at_ms,updated_at,recency_at_ms,recency_at); INSERT INTO threads VALUES ('t','/unrelated','vscode',0,0,2,0,0,0)",
    thread_history_1:
      "CREATE TABLE thread_turns(thread_id,status,started_at,completed_at,rollout_ordinal)",
    goals_1: "CREATE TABLE thread_goals(thread_id,status)",
    queue_1: "CREATE TABLE queued_items(thread_id)",
  })) {
    const db = new DatabaseSync(join(data, name + ".sqlite"));
    db.exec(sql);
    db.close();
  }
  writeFileSync(join(base, "lsof"), "#!/bin/sh\necho n/unrelated\n", {
    mode: 0o700,
  });
  writeFileSync(
    join(base, "docker"),
    `#!/bin/sh
case "$3 $4" in
"context inspect") echo '"unix:///tmp/orbstack.sock"';;
"info --format") echo 'fixture-engine';;
"container ls"|"image ls") exit 0;;
"system df") echo '{"Type":"Images","Size":"0B","Reclaimable":"0B"}';;
*) exit 1;;
esac
`,
    { mode: 0o700 },
  );
}
function fixture(t, siblings = false) {
  const base = realpathSync(mkdtempSync(join(tmpdir(), "storage-apply-")));
  t.after(() => rmSync(base, { force: true, recursive: true }));
  tools(base);
  const env = {
    ...process.env,
    HOME: base,
    PATH: base + ":" + process.env.PATH,
  };
  const repo = join(base, "repo");
  mkdirSync(repo);
  const git = (...args) =>
    execFileSync("git", ["-C", repo, ...args], {
      env,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"],
    });
  git("init");
  git("config", "user.name", "Fixture");
  git("config", "user.email", "fixture@example.test");
  git("config", "commit.gpgsign", "false");
  writeFileSync(join(repo, ".gitignore"), "node_modules/\n.next/\n");
  git("add", ".");
  git("commit", "-m", "fixture");
  const path = join(base, "fixture");
  git("worktree", "add", "--detach", path);
  const gd = git("-C", path, "rev-parse", "--absolute-git-dir").trim();
  const target = join(path, "node_modules");
  if (siblings) mkdirSync(join(path, ".next"));
  mkdirSync(target);
  writeFileSync(join(target, "generated"), "disposable");
  const old = new Date(Date.now() - 16 * dayMs);
  for (const p of [
    path,
    join(path, ".gitignore"),
    join(path, ".next"),
    target,
    join(target, "generated"),
    join(gd, "HEAD"),
    join(gd, "index"),
    join(gd, "logs/HEAD"),
  ]) {
    if (existsSync(p)) utimesSync(p, old, old);
  }
  const json = execFileSync(process.execPath, [cli, "plan", "--json"], {
    env,
    encoding: "utf8",
  });
  assert.equal(
    JSON.parse(json).entries.filter((e) => e.approval).length,
    siblings ? 2 : 1,
  );
  const file = join(base, "plan.json");
  writeFileSync(file, json);
  return { env, path, target, args: [cli, "apply", "--report", file] };
}

// Simulate terminal input only inside a disposable subprocess with a private HOME.
function answer(f, approve) {
  const setup = "process.stdin.isTTY=true;process.stderr.isTTY=true";
  const proc = spawn(
    process.execPath,
    [
      "--import",
      "data:text/javascript," + encodeURIComponent(setup),
      ...f.args,
    ],
    { env: f.env, timeout: 20000 },
  );
  let prompt = "";
  let output = "";
  let answered = false;
  proc.stderr.on("data", (data) => {
    prompt += data;
    const match = prompt.match(/REMOVE [12] [a-f0-9]{8}/);
    if (!answered && match) {
      answered = true;
      proc.stdin.write((approve ? match[0] : "cancel") + "\n");
    }
  });
  proc.stdout.on("data", (d) => {
    output += d;
  });
  return new Promise((resolve, reject) => {
    proc.once("error", reject);
    proc.once("close", (status) => resolve({ status, prompt, output }));
  });
}
test("the CLI rejects pipes and cancellation, removes only an approved fixture", async (t) => {
  const f = fixture(t);
  const piped = spawnSync(process.execPath, f.args, {
    env: f.env,
    input: "yes\n",
    encoding: "utf8",
  });
  assert.match(piped.stderr, /interactive terminal/);
  assert.equal((await answer(f, false)).status, 1);
  assert.ok(existsSync(f.target));
  const done = await answer(f, true);
  assert.equal(done.status, 0, done.prompt);
  assert.equal(JSON.parse(done.output).results[0].status, "removed");
  assert.ok(!existsSync(f.target));
  assert.ok(existsSync(join(f.path, ".git")));
});
test("a nested change after the plan holds the directory and preserves links", async (t) => {
  const f = fixture(t);
  symlinkSync(join(f.path, ".gitignore"), join(f.target, "link"));
  const result = await answer(f, true);
  assert.equal(result.status, 2, result.prompt);
  assert.equal(JSON.parse(result.output).results[0].status, "held");
  assert.ok(existsSync(join(f.target, "generated")));
});

test("an active schedule protects a path with no matching chat", async (t) => {
  const f = fixture(t);
  const job = join(f.env.HOME, ".codex/automations/job");
  mkdirSync(job);
  writeFileSync(
    join(job, "automation.toml"),
    'status = "ACTIVE"\nprompt = "' + f.path + '"',
  );
  const result = await answer(f, true);
  assert.equal(result.status, 2, result.prompt);
  assert.ok(existsSync(f.target));
});

test("a sibling that changes during removal is held", async (t) => {
  const f = fixture(t, true);
  const file = join(f.env.HOME, "lsof");
  writeFileSync(
    file,
    `#!/bin/sh
echo n/unrelated
if [ ! -d "${f.path}/.next" ]; then echo changed > "${f.target}/generated"; fi
`,
  );
  const result = await answer(f, true);
  assert.equal(result.status, 2, result.prompt);
  assert.ok(existsSync(f.target));
  assert.ok(!existsSync(join(f.path, ".next")));
});
