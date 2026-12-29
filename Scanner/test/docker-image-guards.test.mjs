import assert from "node:assert/strict";
import { test } from "node:test";
import {
  context,
  missingImage,
  guardedCommand,
} from "../scripts/docker-fixtures/host.mjs";
import { ready } from "./docker-image-pair.mjs";

const rm = (key) => ["image", "rm", "--no-prune", key];

test("a tag moved during the final container list or engine guard blocks every removal", (t) => {
  for (const step of ["list", "guard"]) {
    const { engine, approve, base } = ready(t);
    const [image, sibling] = engine.images;
    const [alias] = image.RepoTags.toSorted();
    let observed = false;
    let moved = false;
    const move = () => {
      if (!observed || moved) return;
      image.RepoTags = image.RepoTags.filter((ref) => ref !== alias);
      sibling.RepoTags.push(alias);
      moved = true;
    };
    engine.onRead = ([kind, action, ref]) => {
      if (kind === "image" && action === "inspect" && ref === alias)
        observed = true;
      if (step === "list" && kind === "container" && action === "ls") move();
    };
    if (step === "guard") engine.onGuard = move;
    const result = approve(base).perform();
    assert(moved);
    assert.deepEqual(engine.effects, []);
    assert.equal(result.status, "held");
    assert.equal(engine.events().at(-1).pending, null);
  }
});

test("a force refusal after verified untagging reports both effects and stops", (t) => {
  for (const stop of [2, 3]) {
    const { engine, approve, base } = ready(t);
    const tags = engine.images[0].RepoTags.toSorted();
    engine.onDispatch = () => {
      if (engine.effects.length === stop)
        throw Object.assign(new Error("conflict"), {
          code: "IMAGE_REQUIRES_FORCE",
        });
    };
    const { perform } = approve(base);
    const result = perform();
    assert.equal(result.status, "unverified");
    assert.equal(result.detail, "partialImageRequiresForce");
    assert.deepEqual(engine.effects, [...tags, base].slice(0, stop).map(rm));
    assert.deepEqual(engine.images[0].RepoTags, tags.slice(stop - 1));
    const last = engine.events().at(-1);
    assert.equal(last.pending, null);
    assert.equal(last.detail, result.detail);
    assert.throws(perform, /unavailable/);
  }
});

test("a reference reassigned after survivor inspection invalidates final verification", (t) => {
  const { engine, approve, base } = ready(t);
  const [image, sibling] = engine.images;
  const [alias] = image.RepoTags.toSorted();
  let lists = 0;
  engine.onRead = ([kind, action]) => {
    if (engine.effects.at(-1)?.at(-1) !== base) return;
    if (kind === "container" && action === "ls" && ++lists === 2)
      sibling.RepoTags.push(alias);
  };
  const result = approve(base).perform();
  assert(sibling.RepoTags.includes(alias));
  assert.equal(result.status, "unverified");
  assert.equal(engine.events().at(-1).pending.target, base);
  assert.equal(engine.effects.length, 3);
});

test("a stopped reference created during the final guard prevents dispatch", (t) => {
  const { engine, approve, base } = ready(t);
  let checked = false;
  engine.onRead = ([kind, action, ref]) => {
    if (kind === "image" && action === "inspect" && ref.endsWith(":alias"))
      checked = true;
  };
  engine.onGuard = () => {
    if (checked && !engine.containers.length)
      engine.containers.push({
        Id: "e".repeat(64),
        Image: base,
        State: { Status: "exited" },
      });
  };
  const result = approve(base).perform();
  assert.equal(engine.containers.length, 1);
  assert.deepEqual(engine.effects, []);
  assert.equal(result.status, "held");
});

test("the approval clock is checked after the last reference read", (t) => {
  const { engine, approve, base, tick } = ready(t);
  let reads = 0;
  engine.onRead = ([kind, action, ref]) => {
    if (
      kind === "image" &&
      action === "inspect" &&
      ref.endsWith(":alias") &&
      ++reads === 2
    )
      tick(60_001);
  };
  const result = approve(base).perform();
  assert.equal(reads, 2);
  assert.deepEqual(engine.effects, []);
  assert.equal(result.status, "held");
});

test("an unavailable digest lookup leaves the intent pending through recovery", (t) => {
  const { engine, approve, base } = ready(t);
  const [image] = engine.images;
  const refs = [base, ...image.RepoTags.toSorted(), ...image.RepoDigests];
  const reads = [];
  let offline = true;
  engine.onRead = ([kind, action, ref]) => {
    if (
      engine.effects.at(-1)?.at(-1) !== base ||
      kind !== "image" ||
      action !== "inspect" ||
      !refs.includes(ref)
    )
      return;
    reads.push(ref);
    if (offline && ref === refs.at(-1)) throw new Error("offline");
  };
  const result = approve(base).perform();
  assert.equal(result.status, "unverified");
  assert.deepEqual(reads, refs);
  assert.equal(engine.events().at(-1).pending.target, base);
  assert.throws(() => engine.run("recover"), /offline/);
  assert.equal(engine.events().at(-1).pending.target, base);
  offline = false;
  assert.equal(engine.run("recover").pending, null);
  assert.deepEqual(reads, [...refs, ...refs, ...refs]);
  assert.equal(engine.effects.length, 3);
});

test("a change to the pinned engine during final lookups leaves the removal unverified", (t) => {
  const { engine, approve, base } = ready(t);
  const [digest] = engine.images[0].RepoDigests;
  engine.onRead = ([kind, action, ref]) => {
    if (kind === "image" && action === "inspect" && ref === digest)
      engine.host.socket = "replaced";
  };
  assert.equal(approve(base).perform().status, "unverified");
  assert.equal(engine.events().at(-1).pending.target, base);
  assert.equal(engine.effects.length, 3);
});

test("only an exact Docker miss proves absence while letting the engine guard run", () => {
  const ref = "storagebar-example:alias";
  const args = [...context, "image", "inspect", ref];
  const stderr = "Error response from daemon: No such image: " + ref;
  const miss = { status: 1, stdout: "[]\n", stderr };
  assert(missingImage(args, miss));
  assert(
    missingImage(args, {
      ...miss,
      stdout: "",
      stderr: "Error: No such image: " + ref,
    }),
  );
  assert(!missingImage([...args, "extra"], miss));
  for (const fault of [
    { status: 0 },
    { error: new Error("timed out") },
    { stdout: "[{}]" },
    { stderr: stderr + "-other" },
    { stderr: "Cannot connect to the Docker daemon" },
    { stderr: stderr + "\nconnection closed" },
  ])
    assert(!missingImage(args, { ...miss, ...fault }));
  const docker = guardedCommand(([kind]) => {
    if (kind === "info") return "test-engine";
    throw Object.assign(new Error("No such image"), {
      code: "IMAGE_NOT_FOUND",
    });
  }, "test-engine");
  assert.throws(() => docker(args.slice(2)), { code: "IMAGE_NOT_FOUND" });
  assert.equal(docker(["info", "--format", "{{.ID}}"]), "test-engine");
});
