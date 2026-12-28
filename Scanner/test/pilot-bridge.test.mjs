import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import process from "node:process";
import { test } from "node:test";
import { URL } from "node:url";
import { fixture } from "./cache-fixture.mjs";

// The bridge resolves the default policy on import. Use a new process with
// the disposable HOME and fake Docker and lsof already in place.
function exercise(t, check, removed = false) {
  const f = fixture(t, "separate");
  const module = new URL(
    "../dist/maintenance/pilot-bridge.js",
    import.meta.url,
  );
  const program = `
    import assert from "node:assert/strict";
    import { createHash, randomUUID } from "node:crypto";
    import fs from "node:fs";
    import { join } from "node:path";
    import { mock } from "node:test";
    import { pilotBridge } from ${JSON.stringify(module.href)};
    const targets = JSON.parse(fs.readFileSync(0, "utf8"));
    const dir = join(process.env.HOME, "private");
    fs.mkdirSync(dir, {mode: 0o700});
    const pin = join(dir, "cache-pilot.pin");
    const used = join(dir, "cache-pilot.used");
    const registration = "Fixture ⛰\\n";
    const write = (path, data) => fs.writeFileSync(path, data, {mode: 0o600});
    write(pin, registration);
    const open = (inventory, fixture) => pilotBridge(dir, registration, process.ppid, inventory, fixture);
    const scan = (bridge) => JSON.parse(bridge(JSON.stringify({operation: "scan", requestID: randomUUID()})));
    const prepare = (bridge, target = targets[0]) => {
      const {token, report} = scan(bridge);
      assert.ok(report);
      return JSON.stringify({operation: "perform", requestID: randomUUID(),
        token, id: randomUUID(), index: 0, targets: [target]}) + " ";
    };
    const claim = (line) => write(used, createHash("sha256").update(line).digest("hex"));
    (${check})({assert, fs, mock, dir, pin, used, registration, write, open, scan, prepare, claim, targets, pilotBridge});
  `;
  execFileSync(process.execPath, ["--input-type=module", "--eval", program], {
    env: f.env,
    input: JSON.stringify(f.targets),
    timeout: 30_000,
    stdio: ["pipe", "pipe", "pipe"],
  });
  assert.equal(existsSync(f.target), !removed);
  for (const target of f.targets.slice(removed ? 1 : 0)) {
    assert.equal(readFileSync(join(target, "generated"), "utf8"), "disposable");
  }
}

test("one exact claim allows one cache, a post-check and no second attempt", (t) => {
  exercise(
    t,
    ({ assert, open, prepare, targets, claim, fs, used }) => {
      let inventories = 0;
      const checked = [];
      const bridge = open(
        (entries) => {
          assert.ok(entries.some((e) => e.target === targets[1]));
          inventories++;
        },
        (paths) => checked.push(paths),
      );
      const line = prepare(bridge);
      claim(line);
      const digest = fs.readFileSync(used, "utf8");
      const reply = bridge(line);
      assert.ok(!reply.includes("\n"));
      assert.equal(JSON.parse(reply).status, "removed");
      assert.deepEqual(checked, [[targets[0]]]);
      assert.equal(fs.readFileSync(used, "utf8"), digest);
      const second = prepare(bridge, targets[1]);
      assert.equal(inventories, 2);
      claim(second);
      assert.throws(() => bridge(second));
      assert.deepEqual(checked, [[targets[0]]]);
    },
    true,
  );
});

test("a scan requires the parent, exact registration and private canonical files", (t) => {
  exercise(
    t,
    ({
      assert,
      fs,
      dir,
      pin,
      registration,
      write,
      open,
      scan,
      pilotBridge,
    }) => {
      const reject = (bridge = open()) =>
        assert.throws(() => scan(bridge), /Pilot unavailable/);
      reject(pilotBridge(dir, registration, process.ppid + 1));
      fs.symlinkSync(dir, dir + "-alias");
      reject(pilotBridge(dir + "-alias", registration, process.ppid));
      fs.chmodSync(dir, 0o750);
      reject();
      fs.chmodSync(dir, 0o700);
      fs.chmodSync(pin, 0o640);
      reject();
      fs.chmodSync(pin, 0o600);
      fs.linkSync(pin, pin + "-link");
      reject();
      fs.unlinkSync(pin + "-link");
      fs.renameSync(pin, pin + "-original");
      fs.symlinkSync(pin + "-original", pin);
      reject();
      fs.unlinkSync(pin);
      reject();
      write(pin, registration.trim());
      reject();
      write(pin, registration);
      const bridge = open();
      assert.ok(scan(bridge).report);
      write(pin, registration + "extra");
      reject(bridge);
      write(pin, registration);
      reject(bridge);
    },
  );
});

test("revocation during inventory withholds the report and retires the session", (t) => {
  exercise(t, ({ assert, open, scan, pin, registration, write }) => {
    const bridge = open(() => write(pin, "revoked"));
    assert.throws(() => scan(bridge));
    write(pin, registration);
    assert.throws(() => scan(bridge));
  });
});

test("JSON-equivalent input with different bytes retires the session", (t) => {
  exercise(t, ({ assert, open, prepare, claim, scan }) => {
    const bridge = open();
    const line = prepare(bridge);
    claim(line.trim());
    assert.throws(() => bridge(line));
    claim(line);
    assert.throws(() => bridge(line));
    assert.throws(() => scan(bridge));
  });
});

test("an absent, shared, linked or malformed claim cannot authorize a request", (t) => {
  exercise(t, ({ assert, open, prepare, claim, fs, used }) => {
    const reject = (alter) => {
      const bridge = open();
      const line = prepare(bridge);
      claim(line);
      alter();
      assert.throws(() => bridge(line));
    };
    reject(() => fs.unlinkSync(used));
    reject(() => fs.appendFileSync(used, "\n"));
    reject(() => fs.chmodSync(used, 0o640));
    fs.chmodSync(used, 0o600);
    reject(() => fs.linkSync(used, used + "-link"));
    fs.unlinkSync(used + "-link");
    reject(() => {
      fs.renameSync(used, used + "-original");
      fs.symlinkSync(used + "-original", used);
    });
  });
});

test("a rejected fixture callback retires the session before execution", (t) => {
  exercise(t, ({ assert, open, prepare, claim, scan }) => {
    const bridge = open(undefined, () => {
      throw new Error("Outside the fixture");
    });
    const line = prepare(bridge);
    claim(line);
    assert.throws(() => bridge(line));
    assert.throws(() => scan(bridge));
  });
});

test("revocation of either file at the staging gate holds the cache permanently", (t) => {
  exercise(t, ({ assert, fs, mock, open, prepare, claim, scan, pin, used }) => {
    for (const path of [pin, used]) {
      const bridge = open();
      const line = prepare(bridge);
      claim(line);
      const enter = process.chdir;
      const hook = mock.method(
        process,
        "chdir",
        (dir) => {
          enter(dir);
          fs.renameSync(path, path + "-revoked");
        },
        { times: 1 },
      );
      assert.equal(JSON.parse(bridge(line)).status, "held");
      assert.equal(hook.mock.callCount(), 1);
      fs.renameSync(path + "-revoked", path);
      assert.throws(() => scan(bridge));
    }
  });
});
