import { Buffer } from "node:buffer";
import { createRequire } from "node:module";
import process from "node:process";
import { URL } from "node:url";
import assert from "node:assert/strict";
import {
  mkdtempSync,
  realpathSync,
  readFileSync,
  readdirSync,
  mkdirSync,
  rmSync,
  writeFileSync,
  existsSync,
  utimesSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { execFileSync } from "node:child_process";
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
  commands(base);
  return join(config, "maintenance.json");
}

function commands(base) {
  writeFileSync(join(base, "lsof"), "#!/bin/sh\necho n/unrelated\n", {
    mode: 0o700,
  });
  writeFileSync(
    join(base, "docker"),
    `#!/bin/sh
case "$3 $4" in
"context inspect") echo '"unix:///tmp/orbstack.sock"';;
"info --format") echo 'fixture-engine';;
"container ls") if [ -f "$HOME/bind" ]; then echo "ffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffff"; fi;;
"container inspect") cat "$HOME/bind";;
"image ls") if [ -f "$HOME/bind" ]; then echo "sha256:aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"; fi;;
"system df") echo '{"Type":"Images","Size":"0B","Reclaimable":"0B"}';;
*) exit 1;;
esac
`,
    { mode: 0o700 },
  );
}

// Only tests and staging ship the generator. Rehearsals have a signed,
// fixed file list and embedded contents, never a package manager.
let sample;
const files = [
  "package.json",
  "package-lock.json",
  "example-1.0.0.tgz",
  "node_modules/.package-lock.json",
  "node_modules/example/package.json",
  "node_modules/example/generated",
  "node_modules/example/cache/build.js",
];

function generate(parent) {
  const { packageFiles } = createRequire(import.meta.url)("./offline-npm.mjs");
  return packageFiles(parent, files);
}

export function dependencySample() {
  return JSON.stringify(
    generate(tmpdir()).map(([, data]) => data.toString("base64")),
  );
}

export function useDependencySample() {
  const url = new URL("./dependency-sample.json", import.meta.url);
  if (!existsSync(url)) return false;
  const encoded = JSON.parse(readFileSync(url, "utf8"));
  assert.ok(Array.isArray(encoded) && encoded.length === files.length);
  sample = files.map((file, index) => {
    const data = encoded[index];
    assert.ok(typeof data === "string" && data.length > 0);
    const bytes = Buffer.from(data, "base64");
    assert.equal(bytes.toString("base64"), data);
    return [file, bytes];
  });
  return true;
}

export function npmInputs(root, installed = false) {
  sample ??= generate(dirname(root));
  for (const [name, bytes] of sample) {
    if (installed !== name.startsWith("node_modules/")) continue;
    const path = join(root, name);
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, bytes);
  }
}

export function npmPaths(path) {
  if (!sample) return [];
  return [
    "node_modules",
    "node_modules/example",
    "node_modules/example/cache",
    ...sample.map(([name]) => name),
  ].map((name) => join(path, name));
}

export function generatedFile(target) {
  return join(
    target,
    target.endsWith("/node_modules") ? "example/generated" : "generated",
  );
}

function project(base, env, dependencies) {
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
  writeFileSync(
    join(repo, ".gitignore"),
    "node_modules/\n.next/\n.next-local/\n",
  );
  writeFileSync(join(repo, "app.js"), "tracked");
  if (dependencies) npmInputs(repo);
  git("add", ".");
  git("commit", "-m", "fixture");
  return git;
}

export function registrationPaths(root, gd) {
  return [
    join(root, ".git"),
    gd,
    ...readdirSync(gd, { recursive: true }).map((name) => join(gd, name)),
  ];
}

function checkout(git, path, names, branch) {
  git("worktree", "add", ...(branch ? ["-b", branch] : ["--detach"]), path);
  const gd = git("-C", path, "rev-parse", "--absolute-git-dir").trim();
  const outputs = names.map((name) => join(path, name));
  const old = new Date(Date.now() - 16 * dayMs);
  for (const output of outputs) {
    if (output.endsWith("/node_modules")) continue;
    mkdirSync(output);
    writeFileSync(join(output, "generated"), "disposable");
    utimesSync(join(output, "generated"), old, old);
    const nested = join(output, "cache");
    mkdirSync(nested);
    writeFileSync(join(nested, "build.js"), "generated content");
    utimesSync(join(nested, "build.js"), old, old);
    utimesSync(nested, old, old);
    utimesSync(output, old, old);
  }
  if (names.includes("node_modules")) npmInputs(path, true);
  for (const p of [
    ...npmPaths(path),
    path,
    join(path, ".gitignore"),
    join(path, "app.js"),
    ...registrationPaths(path, gd),
  ]) {
    if (existsSync(p)) utimesSync(p, old, old);
  }
  return outputs[0];
}

function publishedProject(git, configPath) {
  const config = JSON.parse(readFileSync(configPath, "utf8"));
  const publishedRef = "refs/remotes/origin/main";
  git("update-ref", publishedRef, "HEAD");
  config.repositories[0].publishedRef = publishedRef;
  config.worktreeDays = 7;
  writeFileSync(configPath, JSON.stringify(config));
}

// Each invocation owns a new temporary HOME. The app walkthrough uses the
// separate layout so an edit to one checkout never affects its neighbor.
export function fixture(t, siblings = false) {
  const base = realpathSync(mkdtempSync(join(tmpdir(), "storage-apply-")));
  t.after(() => rmSync(base, { force: true, recursive: true }));
  const configPath = tools(base);
  const env = {
    HOME: base,
    PATH: base + ":/usr/bin:/bin",
    STORAGEBAR_SCAN_LOCK_DIRECTORY: join(base, "locks"),
    GIT_CONFIG_NOSYSTEM: "1",
    GIT_TERMINAL_PROMPT: "0",
  };
  const linked = siblings === "worktrees";
  const separate = siblings === "separate" || linked;
  const git = project(base, env, !separate);
  if (linked) publishedProject(git, configPath);
  const path = join(base, "fixture");
  const names = separate ? [".next"] : ["node_modules"];
  if (siblings === true) names.push(".next");
  const target = checkout(git, path, names, linked && "fixture");
  if (separate) {
    checkout(
      git,
      join(base, "second project"),
      [".next-local"],
      linked && "sibling",
    );
  }
  const scan = (config = configPath) =>
    JSON.parse(
      execFileSync(
        process.execPath,
        [cli, "plan", "--json", "--config", config],
        {
          env,
          encoding: "utf8",
          stdio: ["ignore", "pipe", "pipe"],
        },
      ),
    );
  const plan = scan();
  const targets = plan.entries.filter((e) => e.approval).map((e) => e.target);
  assert.equal(targets.length, siblings ? 2 : 1);
  const file = join(base, "plan.json");
  writeFileSync(file, JSON.stringify(plan));
  return {
    env,
    path,
    target,
    targets,
    args: [cli, "apply", "--report", file],
    file,
    configPath,
    git,
    scan,
  };
}
