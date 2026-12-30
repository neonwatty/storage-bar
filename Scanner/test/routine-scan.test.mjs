import assert from "node:assert/strict";
import { Buffer } from "node:buffer";
import { spawnSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import {
  chmodSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  realpathSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import process from "node:process";
import { test } from "node:test";
import { packageRoutine } from "../scripts/package-routine.mjs";

const requestID = randomUUID().toUpperCase();
const request = { operation: "scan", requestID };

function pair(t) {
  const scratch = mkdtempSync(join(realpathSync(tmpdir()), "private-scan-"));
  t.after(() => rmSync(scratch, { recursive: true, force: true }));
  const root = join(scratch, "StorageBarRoutine." + "a".repeat(32));
  const inventory = join(root, "Inventory");
  mkdirSync(inventory, { recursive: true, mode: 0o700 });
  const scanner = packageRoutine(root);
  function read(input = request, other = [], home = inventory) {
    return spawnSync(
      process.execPath,
      [
        "--permission",
        "--allow-fs-read=" + scanner,
        "--allow-fs-read=" + home,
        ...other,
        join(scanner, "routine-scan.js"),
        String(process.pid),
      ],
      {
        input: JSON.stringify(input) + "\n",
        timeout: 5000,
        encoding: "utf8",
        env: { HOME: home },
      },
    );
  }
  return { read, root, inventory, scanner };
}

function runStageFixture(t, mode) {
  const stage = join(
    import.meta.dirname,
    "../../scripts/stage-routine-release",
  );
  const fixture = `
    set -eu
    git init -q
    mkdir Scanner
    node -p 'process.versions.node' > Scanner/.nvmrc
    git add Scanner
    git -c user.name=Fixture -c user.email=test@example.test commit -qm initial
    git config status.showUntrackedFiles no
    if [[ $mode == dirty ]]; then touch unexpected; fi
    git() {
      if [[ $mode == unavailable && $1 == status ]]; then return 71; fi
      command git "$@"
    }
    make() {
      echo fixture-build >&2
      if [[ $mode == edit ]]; then echo changed >> Scanner/.nvmrc; fi
      if [[ $mode == move ]]; then
        git -c user.name=Fixture -c user.email=test@example.test commit -qm moved --allow-empty
      fi
    }
    npm() { :; }
    codesign() {
      if [[ $1 != --display ]]; then return 0; fi
      if [[ $mode == mismatch ]]; then
        echo Identifier=other
      else
        echo Identifier=node
      fi
      printf 'CDHash=%040d\\n' 1
      if [[ $mode == displayFailure ]]; then return 73; fi
    }
    # Stop before the script can create a staged directory.
    uuidgen() { echo fixture-stage >&2; return 72; }
    source "$stage"
  `;
  const cwd = mkdtempSync(join(tmpdir(), "routine-stage-"));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  return spawnSync("/bin/bash", ["-c", fixture], {
    cwd,
    encoding: "utf8",
    timeout: 10000,
    env: {
      HOME: cwd,
      GIT_CONFIG_NOSYSTEM: "1",
      mode,
      stage,
      PATH: dirname(process.execPath) + ":/usr/bin:/bin",
    },
  });
}

test("staging requires the same clean revision before and after building", (t) => {
  for (const mode of ["dirty", "unavailable", "edit", "move", "clean"]) {
    const result = runStageFixture(t, mode);
    assert.equal(result.error, undefined);
    assert.equal(result.stdout, "");
    assert.equal(
      result.stderr.includes("fixture-build"),
      !["dirty", "unavailable"].includes(mode),
      mode,
    );
    assert.equal(
      result.stderr.includes("fixture-stage"),
      mode === "clean",
      mode,
    );
    assert.equal(result.status, mode === "clean" ? 72 : 1, result.stderr);
  }
});

test("staging rejects an incompatible or unreadable runtime identity before building", (t) => {
  for (const mode of ["mismatch", "displayFailure"]) {
    const result = runStageFixture(t, mode);
    assert.equal(result.error, undefined);
    assert.equal(result.stdout, "");
    assert.equal(result.stderr.includes("fixture-build"), false, mode);
    assert.equal(result.stderr.includes("fixture-stage"), false, mode);
    assert.equal(result.status, 1, result.stderr);
  }
});

test("the packaged scanner contains only the reviewed files and cannot be restaged", (t) => {
  const { read, root, scanner } = pair(t);
  const files = readdirSync(scanner, { withFileTypes: true });
  assert.ok(files.every((entry) => entry.isFile()));
  const names = files.map((entry) => entry.name).sort();
  assert.deepEqual(names, [
    "activity.js",
    "codex.js",
    "config.js",
    "dependencies.js",
    "docker-time.js",
    "docker.js",
    "entry.js",
    "git-inventory.js",
    "history.js",
    "identity.js",
    "model.js",
    "npm-tar.js",
    "package.json",
    "report.js",
    "routine-scan.js",
    "system.js",
    "worktree-plan.js",
    "worktree-scope.js",
  ]);
  const snapshot = () =>
    readdirSync(scanner)
      .sort()
      .map((name) => [name, readFileSync(join(scanner, name))]);
  const before = snapshot();
  assert.throws(() => packageRoutine(root), { code: "EEXIST" });
  assert.deepEqual(snapshot(), before);
  assert.equal(read().status, 0);
});

test("the packaged scanner reads only the empty private volume with real time", (t) => {
  const { read, inventory } = pair(t);
  const start = Date.now();
  const result = read();
  assert.equal(result.status, 0, result.stderr);
  const reply = JSON.parse(result.stdout);
  assert.deepEqual(Object.keys(reply), ["requestID", "report"]);
  assert.equal(reply.requestID, requestID);
  const plan = JSON.parse(Buffer.from(reply.report, "base64").toString());
  assert.ok(
    start <= Date.parse(plan.observedAt) &&
      Date.parse(plan.observedAt) <= Date.now(),
  );
  assert.equal(plan.schemaVersion, 2);
  assert.deepEqual(plan.entries, []);
  assert.deepEqual(plan.issues, []);
  assert.equal(plan.dockerHistory, undefined);
  assert.equal(plan.disk.path, inventory);
  assert.equal(
    plan.activity.interpretation,
    "completed and failed automation 7d, human or unattributed 14d, worktrees 7d",
  );
  assert.deepEqual(readdirSync(inventory), []);
});

test("the scanner rejects every execution, extra flag, alternate root and time control", (t) => {
  const { read, root, inventory } = pair(t);
  for (const input of [
    { ...request, operation: "perform", targets: ["cache"] },
    { ...request, offset: 0 },
    { ...request, now: Date.now() },
    { ...request, path: root },
    { ...request, manifest: "test" },
  ]) {
    assert.equal(read(input).status, 1);
  }
  assert.equal(read(request, ["--allow-child-process"]).status, 1);
  assert.equal(read(request, [], root).status, 1);
  chmodSync(inventory, 0o755);
  assert.equal(read().status, 1);
  chmodSync(inventory, 0o700);
  writeFileSync(join(inventory, ".unexpected"), "preserve");
  assert.equal(read().status, 1);
  assert.deepEqual(readdirSync(inventory), [".unexpected"]);
});

test("a symlink cannot redirect the inventory", (t) => {
  const { read, root, inventory } = pair(t);
  const other = join(root, "other");
  mkdirSync(other, { mode: 0o700 });
  rmSync(inventory, { recursive: true });
  symlinkSync(other, inventory);
  assert.equal(read().status, 1);
  assert.deepEqual(readdirSync(other), []);
});
