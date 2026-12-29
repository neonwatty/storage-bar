import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import process from "node:process";
import { test } from "node:test";
import { URL, fileURLToPath } from "node:url";
import { fixture } from "./cache-fixture.mjs";

// Import the session in a fresh process with only fixture commands. Keep the
// effective policy distinct from the default so a fallback cannot pass.
function exercise(t, check, layout = "separate") {
  const f = fixture(t, layout);
  const config = JSON.parse(readFileSync(f.configPath, "utf8"));
  const path = join(f.env.HOME, "effective.json");
  writeFileSync(path, JSON.stringify({ ...config, worktreeDays: 7 }));
  const module = new URL(
    "../dist/maintenance/cache-session.js",
    import.meta.url,
  );
  const program = `
    import assert from "node:assert/strict";
    import { randomUUID } from "node:crypto";
    import fs from "node:fs";
    import { createCacheSession } from ${JSON.stringify(module.href)};
    const { path, targets } = JSON.parse(fs.readFileSync(0, "utf8"));
    const connect = (mode = false) => {
      const handle = createCacheSession(path, undefined, mode, () => true);
      const send = (input) => handle({ requestID: randomUUID(), ...input });
      const scan = () => {
        const { token, report } = send({ operation: "scan" });
        const plan = JSON.parse(Buffer.from(report, "base64").toString());
        assert.match(plan.activity.interpretation, /worktrees 7d$/);
        assert.deepEqual(plan.entries.filter(e => e.approval).map(e => e.target), targets);
        return { operation: "perform", token, id: randomUUID(), targets, index: 0 };
      };
      return { send, scan };
    };
    (${check})({assert, fs, path, connect, targets});
  `;
  execFileSync(process.execPath, ["--input-type=module", "--eval", program], {
    env: f.env,
    input: JSON.stringify({ path, targets: f.targets }),
    timeout: 30_000,
    stdio: ["pipe", "pipe", "pipe"],
  });
  return f;
}

function unchanged(target) {
  assert.equal(readFileSync(join(target, "generated"), "utf8"), "disposable");
}

test("only the selected dependency folder can run in a routine batch", (t) => {
  const f = exercise(
    t,
    ({ assert, connect, targets }) => {
      const dependencies = targets.find((p) => p.endsWith("/node_modules"));
      const cache = targets.find((p) => p.endsWith("/.next"));
      assert.ok(dependencies && cache);
      const pilot = connect(true);
      const request = { ...pilot.scan(), targets: [dependencies] };
      assert.throws(() => pilot.send(request), /one Next.js cache/);
      const routine = connect("batches");
      const batch = { ...routine.scan(), targets: [dependencies] };
      assert.equal(routine.send(batch).status, "removed");
      assert.throws(() => routine.send({ ...batch, targets: [cache] }));
    },
    true,
  );
  unchanged(join(f.path, ".next"));
  assert.throws(() => readFileSync(join(f.path, "node_modules")), {
    code: "ENOENT",
  });
  assert.equal(readFileSync(join(f.path, "app.js"), "utf8"), "tracked");
});

test("session rechecks the effective policy before each ordered attempt", (t) => {
  const f = exercise(t, ({ assert, fs, path, connect }) => {
    const { scan, send } = connect();
    const batch = scan();
    assert.equal(send(batch).status, "removed");
    const original = fs.readFileSync(path, "utf8");
    fs.writeFileSync(
      path,
      JSON.stringify({ ...JSON.parse(original), worktreeDays: 8 }),
    );
    const next = { ...batch, index: 1 };
    assert.equal(send(next).status, "held");
    fs.writeFileSync(path, original);
    assert.throws(() => send(next));
  });
  assert.throws(() => readFileSync(join(f.targets[0], "generated")), {
    code: "ENOENT",
  });
  unchanged(f.targets[1]);
});

test("an approval cannot carry over to a new session or a failed refresh", (t) => {
  const f = exercise(t, ({ assert, fs, path, connect }) => {
    const prior = connect().scan();
    const { scan, send } = connect();
    assert.throws(() => send(prior));
    const fresh = scan();
    assert.throws(() => send(prior));
    const original = fs.readFileSync(path);
    fs.writeFileSync(path, "{}");
    assert.throws(scan);
    fs.writeFileSync(path, original);
    assert.throws(() => send(fresh));
  });
  f.targets.forEach(unchanged);
});

test("manual and scheduled scans leave both eligible caches intact", (t) => {
  const f = fixture(t, "separate");
  const folder = join(f.env.HOME, "daily");
  const entry = fileURLToPath(new URL("../daily.mjs", import.meta.url));
  const run = (args) =>
    execFileSync(process.execPath, args, {
      env: f.env,
      input:
        JSON.stringify({ operation: "perform", targets: f.targets }) + "\n",
      encoding: "utf8",
      stdio: ["pipe", "pipe", "pipe"],
    });
  const manual = JSON.parse(
    run([f.args[0], "plan", "--config", f.configPath, "--json"]),
  );
  f.targets.forEach(unchanged);
  const log = run([entry, "--config", f.configPath, "--report-dir", folder]);
  assert.match(log, /report-only/);
  const files = readdirSync(folder);
  assert.equal(files.length, 1);
  const scheduled = JSON.parse(readFileSync(join(folder, files[0]), "utf8"));
  for (const plan of [manual, scheduled]) {
    assert.equal(plan.mode, "plan");
    assert.deepEqual(
      plan.entries.filter((e) => e.approval).map((e) => e.target),
      f.targets,
    );
  }
  f.targets.forEach(unchanged);
});
