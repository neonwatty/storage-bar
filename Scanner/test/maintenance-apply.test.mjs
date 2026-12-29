import process from "node:process";
import assert from "node:assert/strict";
import {
  mkdirSync,
  writeFileSync,
  existsSync,
  symlinkSync,
  readFileSync,
} from "node:fs";
import { join } from "node:path";
import { spawnSync, spawn } from "node:child_process";
import { test } from "node:test";
import { fixture, generatedFile } from "./cache-fixture.mjs";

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
  assert.ok(existsSync(generatedFile(f.target)));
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
if [ ! -d "${f.path}/.next" ]; then echo changed > "${generatedFile(f.target)}"; fi
`,
  );
  const result = await answer(f, true);
  assert.equal(result.status, 2, result.prompt);
  assert.ok(existsSync(f.target));
  assert.ok(!existsSync(join(f.path, ".next")));
});

function withOverride(t) {
  const f = fixture(t, true);
  const config = join(f.env.HOME, "effective.json");
  const settings = JSON.parse(readFileSync(f.configPath, "utf8"));
  const policy = { ...settings, generatedDays: 15, worktreeDays: 22 };
  writeFileSync(config, JSON.stringify(policy));
  writeFileSync(f.file, JSON.stringify(f.scan(config)));
  f.args.push("--config", config, "--target", f.target);
  return { f, config, policy };
}

test("explicit config and exact target keep terminal confirmation and leave siblings intact", async (t) => {
  const { f } = withOverride(t);
  const sibling = join(f.path, ".next");
  const piped = spawnSync(process.execPath, f.args, {
    env: f.env,
    input: "yes\n",
    encoding: "utf8",
  });
  assert.match(piped.stderr, /interactive terminal/);
  assert.ok(existsSync(f.target));
  const result = await answer(f, true);
  assert.equal(result.status, 0, result.prompt);
  assert.ok(result.prompt.includes(JSON.stringify(f.target)));
  assert.ok(!result.prompt.includes(JSON.stringify(sibling)));
  assert.match(result.prompt, /REMOVE 1 /);
  const { results } = JSON.parse(result.output);
  assert.deepEqual(
    results.map((r) => [r.target, r.status]),
    [[f.target, "removed"]],
  );
  assert.ok(!existsSync(f.target));
  assert.equal(readFileSync(join(sibling, "generated"), "utf8"), "disposable");
  assert.equal(readFileSync(join(f.path, "app.js"), "utf8"), "tracked");
});

test("changing effective settings invalidates approval even if the cache still qualifies", async (t) => {
  const { f, config, policy } = withOverride(t);
  writeFileSync(config, JSON.stringify({ ...policy, worktreeDays: 21 }));
  const result = await answer(f, true);
  assert.equal(result.status, 2, result.prompt);
  assert.equal(JSON.parse(result.output).results[0].status, "held");
  assert.ok(f.targets.every((p) => existsSync(generatedFile(p))));
});

test("ambiguous and invalid options never fall back to a whole-report prompt", async (t) => {
  const f = fixture(t, true);
  for (const options of [
    ["--target", ""],
    ["--target", f.target, "--target", join(f.path, ".next")],
    ["--target", join(f.path, "unreviewed")],
    ["--config", f.configPath, "--config", f.configPath],
  ]) {
    const result = await answer({ ...f, args: [...f.args, ...options] }, false);
    assert.equal(result.status, 1, result.prompt);
    assert.doesNotMatch(result.prompt, /REMOVE [0-9]+ /);
    assert.ok(f.targets.every((p) => existsSync(generatedFile(p))));
  }
});
