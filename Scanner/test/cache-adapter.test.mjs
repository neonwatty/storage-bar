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
import { execFileSync } from "node:child_process";
import { URL } from "node:url";
import { test } from "node:test";
import { fixture, generatedFile } from "./cache-fixture.mjs";

// Keep exercising the standard adapter in a disposable test process. The public
// CLI has no version of this dispatch path or injection point.
function runAdapter(f) {
  const url = new URL("../dist/maintenance/cleanup.js", import.meta.url);
  const config = f.args.indexOf("--config");
  const target = f.args.indexOf("--target");
  const input = {
    plan: JSON.parse(readFileSync(f.file, "utf8")),
    configPath: config < 0 ? f.configPath : f.args[config + 1],
    paths: target < 0 ? f.targets : [f.args[target + 1]],
  };
  const script = `
    import { readFileSync } from "node:fs";
    import { prepareCacheBatch } from ${JSON.stringify(url.href)};
    const { plan, configPath, paths } = JSON.parse(readFileSync(0, "utf8"));
    const batch=prepareCacheBatch(plan, paths, configPath);
    console.log(JSON.stringify(paths.map(path=>batch.next(path))));
  `;
  return JSON.parse(
    execFileSync(process.execPath, ["--input-type=module", "--eval", script], {
      env: f.env,
      input: JSON.stringify(input),
      encoding: "utf8",
      timeout: 30_000,
    }),
  );
}

test("a nested change after the plan holds the directory and preserves links", (t) => {
  const f = fixture(t);
  symlinkSync(join(f.path, ".gitignore"), join(f.target, "link"));
  const result = runAdapter(f);
  assert.equal(result.at(-1).status, "held");
  assert.equal(result[0].target, f.target);
  assert.ok(existsSync(generatedFile(f.target)));
});

test("an active schedule protects a path with no matching chat", (t) => {
  const f = fixture(t);
  const job = join(f.env.HOME, ".codex/automations/job");
  mkdirSync(job);
  writeFileSync(
    join(job, "automation.toml"),
    'status = "ACTIVE"\nprompt = "' + f.path + '"',
  );
  const result = runAdapter(f);
  assert.equal(result.at(-1).status, "held");
  assert.ok(existsSync(f.target));
});

test("a sibling that changes during removal is held", (t) => {
  const f = fixture(t, true);
  const file = join(f.env.HOME, "lsof");
  writeFileSync(
    file,
    `#!/bin/sh
echo n/unrelated
if [ ! -d "${f.path}/.next" ]; then echo changed > "${generatedFile(f.target)}"; fi
`,
  );
  const result = runAdapter(f);
  assert.equal(result.at(-1).status, "held");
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

test("changing effective settings invalidates approval even if the cache still qualifies", (t) => {
  const { f, config, policy } = withOverride(t);
  writeFileSync(config, JSON.stringify({ ...policy, worktreeDays: 21 }));
  const result = runAdapter(f);
  assert.equal(result.at(-1).status, "held");
  assert.equal(result[0].target, f.target);
  assert.ok(f.targets.every((p) => existsSync(generatedFile(p))));
});

test("an explicit config and target leave siblings intact in the standard adapter", (t) => {
  const { f } = withOverride(t);
  const sibling = join(f.path, ".next");
  const results = runAdapter(f);
  assert.deepEqual(
    results.map((r) => [r.target, r.status]),
    [[f.target, "removed"]],
  );
  assert.ok(!existsSync(f.target));
  assert.equal(readFileSync(join(sibling, "generated"), "utf8"), "disposable");
  assert.equal(readFileSync(join(f.path, "app.js"), "utf8"), "tracked");
});
