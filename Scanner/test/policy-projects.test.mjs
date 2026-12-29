import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import {
  mkdtempSync,
  readFileSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import process from "node:process";
import { test } from "node:test";
import { URL } from "node:url";
import { stagePolicy } from "./policy-projects.mjs";

async function staged(t) {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), "settings-test-")));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const previous = process.env.TMPDIR;
  process.env.TMPDIR = dir;
  try {
    const binding = await stagePolicy(t);
    const registration = "storagebar-cache-batches-v1 test\n";
    writeFileSync(join(dir, "cache-batches.pin"), registration, {
      mode: 0o600,
    });
    return { dir, binding, registration };
  } finally {
    if (previous === undefined) delete process.env.TMPDIR;
    else process.env.TMPDIR = previous;
  }
}

function worker(config, check) {
  const projects = new URL("./policy-projects.mjs", import.meta.url);
  const bridge = new URL(
    "../dist/maintenance/pilot-bridge.js",
    import.meta.url,
  );
  const program = `
    import {connectPolicy} from ${JSON.stringify(projects.href)};
    import {randomUUID} from "node:crypto";
    import assert from "node:assert/strict";
    import fs from "node:fs";
    const {dir,binding,registration} = JSON.parse(fs.readFileSync(0,"utf8"));
    const guards = await connectPolicy(dir,binding);
    const {pilotBridge} = await import(${JSON.stringify(bridge.href)});
    const dispatch = pilotBridge(dir, registration, process.ppid, ...guards);
    const send = (request)=>JSON.parse(dispatch(JSON.stringify({requestID:randomUUID(), ...request})));
    const scan = ()=> {
      const reply = send({operation:"scan"});
      const report = JSON.parse(Buffer.from(reply.report,"base64").toString());
      assert.equal(reply.policy.configFingerprint,report.reviewPolicy.configFingerprint);
      return {...reply,ready:report.entries.filter(e=>e.approval).map(e=>e.target)};
    };
    const save = (snapshot,changes)=>send({operation:"savePolicy",policy:{
      expected:snapshot.configFingerprint,editable:{...snapshot.editable,...changes}
    }}).policy;
    const result = (${check})({assert,scan,save});
    process.stdout.write(JSON.stringify(result));
  `;
  return JSON.parse(
    execFileSync(process.execPath, ["--input-type=module", "--eval", program], {
      env: {},
      input: JSON.stringify(config),
      encoding: "utf8",
      stdio: "pipe",
    }),
  );
}

test("the signed pair's settings survive reconnect and restore without a second policy", async (t) => {
  const pair = await staged(t);
  const first = worker(pair, ({ assert, scan, save }) => {
    const { ready, policy } = scan();
    assert.equal(policy.editable.worktreeDays, 7);
    assert.deepEqual(policy.choices, ready);
    const saved = save(policy, { protectedPaths: [ready[0]], stoppedDays: 9 });
    const updated = scan();
    assert.deepEqual(updated.ready, ready.slice(1));
    assert.deepEqual(updated.policy, saved);
    assert.throws(() => save(policy, {}));
    return { policy, saved };
  });
  const second = worker(pair, ({ assert, scan, save }) => {
    const { policy } = scan();
    const restored = save(policy, { protectedPaths: [], stoppedDays: 7 });
    assert.deepEqual(scan().ready, policy.choices);
    return { policy, restored };
  });
  assert.deepEqual(second.policy, first.saved);
  assert.deepEqual(second.restored.editable, first.policy.editable);
  assert.notEqual(
    second.restored.configFingerprint,
    first.policy.configFingerprint,
  );
});

test("the policy rehearsal rejects other paths and altered fixture scope", async (t) => {
  const pair = await staged(t);
  const file = join(
    pair.binding.home,
    ".config/engineering-managers/maintenance.json",
  );
  const bytes = readFileSync(file);
  worker(pair, ({ assert, scan, save }) => {
    const { policy } = scan();
    assert.throws(() => save(policy, { protectedPaths: ["/outside"] }));
    return true;
  });
  assert.deepEqual(readFileSync(file), bytes);
  const bad = { ...JSON.parse(bytes), repositories: [] };
  writeFileSync(file, JSON.stringify(bad));
  worker(pair, ({ assert, scan }) => {
    assert.throws(scan);
    return true;
  });
});
