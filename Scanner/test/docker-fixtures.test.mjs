import assert from "node:assert/strict";
import { test } from "node:test";
import {
  appendFileSync,
  chmodSync,
  linkSync,
  readFileSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";
import { guardedCommand } from "../scripts/docker-fixtures/host.mjs";
import { fixture } from "./docker-fixture-engine.mjs";
import { withJournal } from "../scripts/docker-fixtures/store.mjs";

test("two fresh cycles record exact identities, a newer stop and the empty baseline", (t) => {
  const names = new Set();
  for (let cycle = 0; cycle < 2; cycle++) {
    const engine = fixture(t);
    const { run } = engine;
    const start = run("preflight");
    assert.equal(engine.effects.length, 0);
    names.add(start.run);
    const pair = run("setup");
    assert.equal(pair.inventory.containers.length, 2);
    assert.equal(
      pair.scan.entries.filter((c) => c.decision === "hold").length,
      2,
    );
    assert.deepEqual(
      pair.scan.entries.map((row) => row.finishedAt).sort(),
      pair.inventory.containers.map((container) => container.finishedAt).sort(),
    );
    assert.equal(pair.inventory.images[0].tags.length, 1);
    assert.match(pair.inventory.containers[0].finishedAt, /\.\d{9}Z$/);
    const changed = run("restart");
    assert.notEqual(
      changed.inventory.containers[0].finishedAt,
      pair.inventory.containers[0].finishedAt,
    );
    assert.deepEqual(
      changed.inventory.containers[1],
      pair.inventory.containers[1],
    );
    const final = run("teardown");
    assert.equal(final.phase, "closed");
    assert.deepEqual(engine.images, []);
    assert.deepEqual(engine.containers, []);
    assert.throws(() => run("setup"), /new private run/);
  }
  assert.equal(names.size, 2);
});

test("isolated controls preserve shared layers, multiple tags and a stopped reference", (t) => {
  const engine = fixture(t);
  engine.run("preflight");
  const controls = engine.run("controls");
  const [base, sibling] = controls.inventory.images;
  assert.equal(base.tags.length, 2);
  assert.deepEqual(base.layers, sibling.layers);
  assert.equal(
    controls.inventory.containers[0].labels["maintenance.disposable"],
    undefined,
  );
  const status = (record) =>
    record.scan.history.objects.find((item) => item.id === sibling.id);
  assert.equal(status(controls).state, "unreferenced");
  const referenced = engine.run("reference");
  assert.equal(status(referenced).state, "referenced");
  assert.equal(status(referenced).review, false);
  assert.equal(engine.run("teardown").phase, "closed");
});

test("interrupted create reconciles by direct inspection without a second creation", (t) => {
  const engine = fixture(t);
  engine.run("preflight");
  assert.throws(() => engine.run("interrupt"), /Interrupted/);
  const count = engine.effects.length;
  assert.equal(engine.events().at(-1).inventory.containers.length, 0);
  assert.throws(() => engine.run("resume"), /Reconcile/);
  const result = engine.run("recover");
  assert.equal(result.inventory.containers[0].id, engine.containers[0].Id);
  assert.equal(engine.effects.length, count);
  assert.equal(engine.run("resume").inventory.containers.length, 2);
  assert.equal(engine.effects.filter((args) => args[1] === "create").length, 2);
  assert.equal(engine.run("teardown").phase, "closed");
});

test("a lost pull response, failed pull and unresolved creation cannot silently advance", (t) => {
  const engine = fixture(t);
  engine.run("preflight");
  engine.onDispatch = () => {
    throw new Error("pull unavailable");
  };
  assert.throws(() => engine.run("setup"), /pull unavailable/);
  assert.throws(() => engine.run("resume"), /Reconcile/);
  assert.equal(engine.run("recover").remaining[0], "pull");
  assert.equal(engine.effects.length, 1);
  delete engine.onDispatch;
  engine.onEffect = () => {
    throw new Error("lost reply");
  };
  assert.throws(() => engine.run("resume"), /lost reply/);
  assert.throws(() => engine.run("recover"), /Unproven pull ownership/);
  assert.throws(() => engine.run("teardown"), /Reconcile/);
  assert.equal(engine.images.length, 1);
});

test("additional resources and host or engine drift stop operations", (t) => {
  for (const field of [
    "pids",
    "socket",
    "helperHash",
    "endpoint",
    "expected",
  ]) {
    const engine = fixture(t);
    engine.run("preflight");
    engine.host[field] = "changed";
    assert.throws(() => engine.run("setup"), /baseline field/);
    assert.equal(engine.effects.length, 0);
  }
  const engine = fixture(t);
  engine.volumes = "existing";
  assert.throws(() => engine.run("preflight"), /volume/);
  assert.equal(engine.effects.length, 0);
});

test("engine loss during verification leaves the partial attempt pending", (t) => {
  const engine = fixture(t);
  engine.run("preflight");
  engine.onEffect = () => {
    engine.onGuard = () => {
      throw new Error("offline");
    };
  };
  assert.throws(() => engine.run("setup"), /offline/);
  assert.equal(engine.effects.length, 1);
  assert.equal(engine.events().at(-1).pending.step, "pull");
  assert.throws(() => engine.run("recover"), /offline/);
  assert.equal(engine.effects.length, 1);
});

test("a changed target, run label, tag, mount, exit or running state prevents teardown", (t) => {
  for (const change of [
    (e) => {
      e.containers[0].Id = "a".repeat(64);
    },
    (e) => {
      e.containers[0].Config.Labels = {};
    },
    (e) => {
      e.images[0].RepoTags.push("unrelated:tag");
    },
    (e) => {
      e.containers[0].Mounts.push({ Type: "volume" });
    },
    (e) => {
      e.containers[0].State.FinishedAt = e.nextStamp();
    },
    (e) => {
      e.containers[0].State.Running = true;
    },
    (e) => {
      e.images[0].RepoDigests = [];
    },
  ]) {
    const engine = fixture(t);
    engine.run("preflight");
    engine.run("setup");
    const count = engine.effects.length;
    change(engine);
    assert.throws(() => engine.run("teardown"));
    assert.equal(engine.effects.length, count);
  }
});

test("drift between two removals preserves the first receipt and the sibling", (t) => {
  const engine = fixture(t);
  engine.run("preflight");
  engine.run("setup");
  engine.onGuard = () => {
    if (engine.events().at(-1)?.pending?.step === "remove-second")
      engine.host.socket = "new socket";
  };
  assert.throws(() => engine.run("teardown"), /baseline field/);
  assert.equal(engine.containers.length, 1);
  assert.equal(engine.events().at(-1).inventory.containers.length, 1);
  assert.equal(engine.images.length, 1);
});

test("a private journal refuses simultaneous callers, altered contents and links", (t) => {
  const engine = fixture(t);
  engine.run("preflight");
  withJournal(engine.dir, false, () =>
    assert.throws(() => engine.run("setup"), /active/),
  );
  const journal = readFileSync(engine.manifest, "utf8");
  appendFileSync(engine.manifest, "{");
  assert.throws(() => engine.run("setup"), /Incomplete/);
  writeFileSync(engine.manifest, journal.replace("empty", "changed"));
  assert.throws(() => engine.run("setup"), /Damaged/);
  writeFileSync(engine.manifest, journal);
  chmodSync(engine.manifest, 0o644);
  assert.throws(() => engine.run("setup"), /private file/);
  chmodSync(engine.manifest, 0o600);
  linkSync(engine.manifest, join(engine.dir, "copy"));
  assert.throws(() => engine.run("setup"), /private file/);
  assert.equal(engine.effects.length, 0);
});

test("a contradictory create ID stays unresolved after direct inspection", (t) => {
  const engine = fixture(t);
  engine.run("preflight");
  engine.overrideResponse = "f".repeat(64);
  assert.throws(() => engine.run("setup"), /another ID/);
  assert.throws(() => engine.run("recover"), /another ID/);
  assert.throws(() => engine.run("teardown"), /Reconcile/);
  assert.equal(engine.containers.length, 1);
});

test("independent empty verification cannot authorize a removal", (t) => {
  const engine = fixture(t);
  engine.run("preflight");
  engine.run("setup");
  const count = engine.effects.length;
  assert.throws(() => engine.run("verify-empty"), /not empty/);
  engine.containers = [];
  engine.images = [];
  assert.equal(engine.run("verify-empty").phase, "closed");
  assert.equal(engine.effects.length, count);
});

test("unexpected engine identity or engine loss latches a failure before a later read", () => {
  for (const reason of ["changed", "unavailable"]) {
    let calls = 0;
    const docker = guardedCommand(() => {
      calls++;
      if (reason === "unavailable") throw new Error("offline");
      return "another-engine";
    }, "test-engine");
    assert.throws(() => docker(["info", "--format", "{{.ID}}"]));
    assert.throws(() => docker(["image", "ls"]));
    assert.equal(calls, 1);
  }
});

test("an unknown object is rejected at preflight before inspecting its contents", (t) => {
  const engine = fixture(t);
  engine.containers.push({ Id: "e".repeat(64) });
  const calls = [];
  engine.onRead = (args) => calls.push(args.join(" "));
  assert.throws(() => engine.run("preflight"), /Unexpected Docker resource/);
  assert(!calls.some((args) => args.includes("container inspect")));
  assert.equal(engine.effects.length, 0);
});

test("a pinned digest repeated as a tag stays protected as a digest", (t) => {
  const engine = fixture(t);
  engine.run("preflight");
  engine.onEffect = ([operation]) => {
    if (operation === "pull") {
      const image = engine.images[0];
      image.RepoTags.push(image.RepoDigests[0]);
    }
  };
  const { inventory } = engine.run("setup");
  assert.equal(inventory.images[0].tags.length, 1);
  assert.equal(inventory.images[0].digests.length, 1);
  engine.images[0].RepoTags.push("unexpected@" + engine.images[0].Id);
  assert.throws(() => engine.run("teardown"), /Unknown image tag/);
});
