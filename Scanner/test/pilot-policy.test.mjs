import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { basename, join } from "node:path";
import process from "node:process";
import { test } from "node:test";
import { URL } from "node:url";
import { fixture, generatedFile } from "./cache-fixture.mjs";

// Load modules after isolating HOME, the inventory lock, Git and Docker.
// Only the test body is code. All fixture paths travel separately on stdin.
function exercise(f, check) {
  const module = new URL(
    "../dist/maintenance/cache-session.js",
    import.meta.url,
  );
  const program = `
    import assert from "node:assert/strict";
    import { randomUUID } from "node:crypto";
    import fs from "node:fs";
    import { dirname, join } from "node:path";
    import { mock } from "node:test";
    import { createCacheSession } from ${JSON.stringify(module.href)};
    const { path, targets } = JSON.parse(fs.readFileSync(0, "utf8"));
    const original = fs.readFileSync(path, "utf8");
    let allowed = true;
    const revoke = () => { allowed = false; };
    const dispatch = createCacheSession(path, undefined, true, () => allowed);
    const send = (request) => dispatch({ requestID: randomUUID(), ...request });
    const scan = () => send({operation: "scan"});
    const {token, report} = scan();
    const plan = JSON.parse(Buffer.from(report, "base64").toString());
    assert.ok(!("confirmedPilotID" in plan));
    const refresh = (session = dispatch) => {
      const reply = session({operation: "scan", requestID: randomUUID()});
      assert.ok(!("confirmedPilotID" in reply));
      return JSON.parse(Buffer.from(reply.report, "base64").toString());
    };
    assert.match(plan.activity.interpretation, /worktrees 7d$/);
    assert.deepEqual(plan.entries.filter(e => e.approval).map(e => e.target), targets);
    const batch = { operation: "perform", token, id: randomUUID(), index: 0 };
    const perform = (selected, overrides) => send({ ...batch, targets: selected, ...overrides });
    const change = (settings) => fs.writeFileSync(path, JSON.stringify({ ...JSON.parse(original), ...settings }));
    (${check})({assert, fs, path, targets, perform, scan, change, mock, revoke,
      createCacheSession, randomUUID, id: batch.id, refresh, dirname, join});
  `;
  execFileSync(process.execPath, ["--input-type=module", "--eval", program], {
    env: f.env,
    input: JSON.stringify({ path: f.configPath, targets: f.targets }),
    timeout: 30_000,
    stdio: ["pipe", "pipe", "pipe"],
  });
}

function unchanged(target) {
  assert.equal(readFileSync(generatedFile(target), "utf8"), "disposable");
}

test("the pilot retains inventory but rejects dependencies and altered requests", (t) => {
  const f = fixture(t, true);
  const original = readFileSync(f.configPath);
  assert.match(f.scan().activity.interpretation, /worktrees 30d$/);
  exercise(f, ({ assert, targets, perform }) => {
    const next = targets.find((path) => path.endsWith("/.next"));
    const deps = targets.find((path) => path.endsWith("/node_modules"));
    assert.throws(() => perform([deps]), /one Next.js cache/);
    assert.throws(() => perform([next], { index: 1 }));
    assert.throws(() => perform([deps], { pilot: false }));
    assert.equal(perform([next]).status, "removed");
    assert.throws(() => perform([next]));
  });
  assert.deepEqual(readFileSync(f.configPath), original);
  unchanged(f.target);
  assert.ok(!existsSync(join(f.path, ".next")));
});

test("the pilot selects one .next-local and preserves its unselected peer", (t) => {
  const f = fixture(t, "separate");
  const config = JSON.parse(readFileSync(f.configPath, "utf8"));
  writeFileSync(f.configPath, JSON.stringify({ ...config, worktreeDays: 21 }));
  const original = readFileSync(f.configPath);
  exercise(f, ({ assert, targets, perform }) => {
    assert.throws(() => perform(targets), /one Next.js cache/);
    assert.equal(perform([targets[1]]).status, "removed");
  });
  assert.equal(basename(f.targets[1]), ".next-local");
  assert.ok(!existsSync(f.targets[1]));
  unchanged(f.target);
  assert.deepEqual(readFileSync(f.configPath), original);
});

test("a changed base policy holds the reviewed cache", (t) => {
  const f = fixture(t, "separate");
  exercise(f, ({ assert, targets, perform, change }) => {
    change({ stoppedDays: 21 });
    assert.equal(perform([targets[0]]).status, "held");
  });
  f.targets.forEach(unchanged);
});

test("the seven-day override never relaxes a longer generated minimum", (t) => {
  const f = fixture(t, "separate");
  exercise(f, ({ assert, targets, perform, change, scan }) => {
    change({ generatedDays: 8 });
    assert.equal(perform([targets[0]]).status, "held");
    assert.throws(scan, /inventory-unavailable/);
  });
  f.targets.forEach(unchanged);
});

test("an unavailable configuration prevents removal and a new scan", (t) => {
  const f = fixture(t, "separate");
  exercise(f, ({ assert, targets, perform, fs, path, scan }) => {
    fs.unlinkSync(path);
    assert.equal(perform([targets[0]]).status, "held");
    assert.throws(scan, /inventory-unavailable/);
  });
  f.targets.forEach(unchanged);
});

test("the pilot reads the machine policy again immediately before staging", (t) => {
  const f = fixture(t, "separate");
  exercise(f, ({ assert, targets, perform, change, mock }) => {
    const enter = process.chdir;
    const hook = mock.method(
      process,
      "chdir",
      (dir) => {
        enter(dir);
        change({ stoppedDays: 21 });
      },
      { times: 1 },
    );
    assert.equal(perform([targets[0]]).status, "held");
    assert.equal(hook.mock.callCount(), 1);
  });
  f.targets.forEach(unchanged);
});

test("pilot scans are read-only without an active registration", (t) => {
  const f = fixture(t, "separate");
  exercise(f, ({ assert, targets, path, createCacheSession, randomUUID }) => {
    for (const guard of [
      undefined,
      () => false,
      () => {
        throw new Error("Offline");
      },
    ]) {
      const handle = createCacheSession(path, undefined, true, guard);
      const send = (request) => handle({ requestID: randomUUID(), ...request });
      const { token } = send({ operation: "scan" });
      const batch = {
        operation: "perform",
        token,
        targets: [targets[0]],
        id: randomUUID(),
        index: 0,
      };
      assert.equal(send(batch).status, "held");
      assert.throws(() => send(batch));
    }
  });
  f.targets.forEach(unchanged);
});

test("revoking a pilot claim at the final policy gate preserves both directories", (t) => {
  const f = fixture(t, "separate");
  exercise(f, ({ assert, targets, perform, mock, revoke }) => {
    const enter = process.chdir;
    const hook = mock.method(
      process,
      "chdir",
      (dir) => {
        enter(dir);
        revoke();
      },
      { times: 1 },
    );
    assert.equal(perform([targets[0]]).status, "held");
    assert.equal(hook.mock.callCount(), 1);
    assert.throws(() => perform([targets[0]]));
  });
  f.targets.forEach(unchanged);
});

test("only the performing connection can confirm the original approval", (t) => {
  const f = fixture(t, "separate");
  exercise(
    f,
    ({ assert, targets, perform, id, refresh, createCacheSession, path }) => {
      assert.equal(perform([targets[0]]).status, "removed");
      assert.equal(refresh().confirmedPilotID, id);
      const unrelated = createCacheSession(path, undefined, true, () => true);
      assert.ok(!("confirmedPilotID" in refresh(unrelated)));
    },
  );
  // Re-launch the scanner with the same HOME after removal.
  exercise({ ...f, targets: f.targets.slice(1) }, ({ assert, refresh }) => {
    assert.ok(!("confirmedPilotID" in refresh()));
  });
  unchanged(f.targets[1]);
});

test("a dangling symlink or pending staging folder prevents confirmation", (t) => {
  const f = fixture(t, "separate");
  exercise(
    f,
    ({ assert, targets, perform, id, refresh, fs, dirname, join }) => {
      const target = targets[0];
      fs.renameSync(target, target + "-moved");
      assert.equal(perform([target]).status, "alreadyRemoved");
      assert.equal(refresh().confirmedPilotID, id);
      fs.symlinkSync(target + "-missing", target);
      assert.ok(!("confirmedPilotID" in refresh()));
      fs.unlinkSync(target);
      fs.mkdirSync(join(dirname(target), ".storagebar-pending"));
      assert.ok(!("confirmedPilotID" in refresh()));
    },
  );
  unchanged(f.target + "-moved");
  unchanged(f.targets[1]);
});

test("a fresh policy or Docker engine cannot confirm a different scope", (t) => {
  const f = fixture(t, "separate");
  exercise(f, ({ assert, targets, perform, refresh, change, fs, join }) => {
    assert.equal(perform([targets[0]]).status, "removed");
    change({ stoppedDays: 9 });
    assert.ok(!("confirmedPilotID" in refresh()));
    change({});
    const docker = join(process.env.HOME, "docker");
    const script = fs.readFileSync(docker, "utf8");
    fs.writeFileSync(docker, script.replace("fixture-engine", "new-engine"));
    assert.ok(!("confirmedPilotID" in refresh()));
  });
  unchanged(f.targets[1]);
});

test("a replacement checkout at the original path cannot confirm removal", (t) => {
  const f = fixture(t, "separate");
  exercise(f, ({ assert, targets, perform, refresh, fs, dirname }) => {
    assert.equal(perform([targets[0]]).status, "removed");
    const root = dirname(targets[0]);
    fs.renameSync(root, root + "-retired");
    fs.cpSync(root + "-retired", root, { recursive: true });
    const plan = refresh();
    assert.ok(
      plan.entries.some((e) => e.resource === "worktree" && e.target === root),
    );
    assert.ok(!("confirmedPilotID" in plan));
  });
  unchanged(f.targets[1]);
});
