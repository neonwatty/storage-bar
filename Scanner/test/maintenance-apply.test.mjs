import process from "node:process";
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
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
test("the legacy CLI refuses a pipe or a terminal response without an app review", async (t) => {
  const f = fixture(t);
  const piped = spawnSync(process.execPath, f.args, {
    env: f.env,
    input: "yes\n",
    encoding: "utf8",
  });
  assert.match(piped.stderr, /interactive terminal/);
  for (const approve of [false, true]) {
    const result = await answer(f, approve);
    assert.notEqual(result.status, 0);
    assert.doesNotMatch(result.prompt, /REMOVE [0-9]+ /);
    assert.ok(existsSync(generatedFile(f.target)));
  }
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
