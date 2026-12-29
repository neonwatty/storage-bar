import { execFileSync } from "node:child_process";
import {
  copyFileSync,
  mkdirSync,
  mkdtempSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import process from "node:process";
import { test } from "node:test";
import { URL } from "node:url";
import { dependencySample } from "./cache-fixture.mjs";

// Match the signed fixture payload. The module that runs npm is never copied.
function harness(t, sample) {
  const base = mkdtempSync(join(tmpdir(), "storage-npm-rehearsal-"));
  t.after(() => rmSync(base, { recursive: true, force: true }));
  symlinkSync(new URL("../dist", import.meta.url), join(base, "dist"));
  const cwd = join(base, "test");
  mkdirSync(cwd);
  for (const name of ["cache-fixture.mjs", "pilot-projects.mjs"]) {
    copyFileSync(new URL(name, import.meta.url), join(cwd, name));
  }
  if (sample !== undefined)
    writeFileSync(join(cwd, "dependency-sample.json"), sample);
  return (check) => {
    const code = `
      import assert from "node:assert/strict";
      import { readFileSync } from "node:fs";
      import { join } from "node:path";
      import { prepareProjects } from "./pilot-projects.mjs";
      (${check})({ assert, readFileSync, join, prepareProjects });
    `;
    execFileSync(process.execPath, ["--input-type=module", "--eval", code], {
      cwd,
      env: {},
      timeout: 30_000,
      stdio: ["ignore", "pipe", "pipe"],
    });
  };
}

test("dependency rehearsal restores the signed sample without npm", (t) => {
  harness(
    t,
    dependencySample(),
  )(({ assert, readFileSync, join, prepareProjects }) => {
    const [verify, check] = prepareProjects();
    const base = process.env.HOME;
    const read = (file) => readFileSync(join(base, "fixture", file));
    const plan = JSON.parse(readFileSync(join(base, "plan.json")));
    const targets = plan.entries.filter((e) => e.approval).map((e) => e.target);
    const modules = join(base, "fixture/node_modules");
    const cache = join(base, "fixture/.next");
    assert.deepEqual(targets.sort(), [cache, modules]);
    verify(plan.entries);
    check([modules]);
    assert.throws(() => check([join(base, "fixture/app.js")]));
    assert.equal(
      read("node_modules/example/generated").toString(),
      "disposable",
    );
    assert.equal(read(".next/generated").toString(), "disposable");
    assert.ok(read("example-1.0.0.tgz").length);
    assert.ok(read("node_modules/.package-lock.json").length);
  });
});

test("malformed embedded bytes cannot select a fallback project", (t) => {
  harness(
    t,
    '["../unexpected"]',
  )(({ assert, prepareProjects }) => {
    assert.throws(() => prepareProjects(), assert.AssertionError);
  });
});

test("ordinary rehearsals still prepare two separate Next.js projects", (t) => {
  harness(t)(({ assert, readFileSync, join, prepareProjects }) => {
    prepareProjects();
    const home = process.env.HOME;
    const plan = JSON.parse(readFileSync(join(home, "plan.json")));
    const targets = plan.entries.filter((e) => e.approval).map((e) => e.target);
    assert.deepEqual(targets.sort(), [
      join(home, "fixture/.next"),
      join(home, "second project/.next-local"),
    ]);
  });
});
