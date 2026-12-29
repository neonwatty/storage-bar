import { strict as assert } from "node:assert";
import { execFileSync } from "node:child_process";
import { gunzipSync } from "node:zlib";
import { hash } from "./host.mjs";
import { source, labels, runLabel } from "./inspect.mjs";

const platform = ["--platform", "linux/arm64"];
const base = ["pull", "base"];
const pair = ["create-first", "start-first", "create-second", "start-second"];
export const sequences = {
  setup: [...base, ...pair],
  controls: [...base, "alias", "import", "create-plain", "start-plain"],
  images: [...base, "alias", "import"],
  reference: ["create-reference", "start-reference"],
  restart: ["start-first"],
};

export function teardown({ containers, images }) {
  if (containers.length) return "remove-" + containers[0].role;
  if (images.some((i) => i.sibling)) return "retire-sibling";
  const tag = images[0]?.tags[0];
  if (tag) return "untag-" + tag.split(":")[1];
  if (images.length) return "retire-base";
}

// docker save produces a tar archive. Read only a pinned image's one layer
// into memory, verify its uncompressed digest and import it without a build.
export function layerArchive(archive, layer) {
  const read = (name) =>
    execFileSync("/usr/bin/tar", ["-xOf", "-", name], {
      input: archive,
      maxBuffer: 32 * 1024 * 1024,
      timeout: 10000,
      env: {},
    });
  const manifest = JSON.parse(read("manifest.json"));
  assert.equal(manifest.length, 1, "Unexpected archive images");
  const { Layers } = manifest[0];
  assert.equal(Layers.length, 1, "Unexpected archive layers");
  assert.match(
    Layers[0],
    /^(?:blobs\/sha256\/[a-f0-9]{64}|[a-f0-9]{64}\/layer\.tar)$/,
    "Unexpected archive path",
  );
  const raw = read(Layers[0]);
  const data =
    raw[0] === 0x1f && raw[1] === 0x8b
      ? gunzipSync(raw, { maxOutputLength: 32 * 1024 * 1024 })
      : raw;
  assert.equal("sha256:" + hash(data), layer, "Archive layer mismatch");
  return data;
}

function create(run, role, id) {
  return [
    "container",
    "create",
    "--pull",
    "never",
    "--name",
    run + "-" + role,
    "--network",
    "none",
    "--restart",
    "no",
    "--read-only",
    ...Object.entries(labels(run, role)).flatMap(([k, v]) => [
      "--label",
      k + "=" + v,
    ]),
    id,
    "/bin/true",
  ];
}

export function plan(step, run, { images, containers }) {
  const image = images.find((i) => !i.sibling);
  const sibling = images.find((i) => i.sibling);
  const [action, role] = step.split("-");
  const item = containers.find((c) => c.role === role);
  const tag = run + ":" + (role ?? step);
  switch (action) {
    case "pull":
      assert(!images.length && !containers.length, "Expected an empty engine");
      return ["pull", ...platform, source];
    case "base":
    case "alias":
      assert(!image.tags.includes(tag), "Tag collision");
      return ["image", "tag", image.id, tag];
    case "import":
      assert(!sibling, "Sibling collision");
      return [
        "image",
        "import",
        ...platform,
        "--change",
        "LABEL " + runLabel + "=" + run,
        "-",
        run + ":sibling",
      ];
    case "create":
      assert(!item, "Name collision");
      return create(run, role, (role === "reference" ? sibling : image).id);
    case "start":
      return ["container", "start", "--attach", item.id];
    case "remove":
      return ["container", "rm", item.id];
    case "untag":
      assert(
        !containers.length && image.tags.includes(tag),
        "Image in use or tag changed",
      );
      return ["image", "rm", "--no-prune", tag];
    case "retire":
      assert(!containers.length, "Image in use");
      return [
        "image",
        "rm",
        "--no-prune",
        (role === "sibling" ? sibling : image).id,
      ];
    default:
      throw new Error("Unknown fixture operation");
  }
}

function nanos(stamp) {
  const [whole, fraction = ""] = stamp.slice(0, -1).split(".");
  return (
    BigInt(Date.parse(whole + "Z")) * 1000000n + BigInt(fraction.padEnd(9, "0"))
  );
}

function changedContainer(action, role, before, after, output) {
  const old = before.find((c) => c.role === role);
  const item = after.find((c) => c.role === role);
  assert.deepEqual(
    after.filter((c) => c !== item),
    before.filter((c) => c !== old),
    "Sibling container changed",
  );
  if (action === "create") {
    assert(
      !old && item?.status === "created",
      "Expected the named new container",
    );
    if (output !== undefined)
      assert.equal(output, item.id, "Create returned another ID");
  } else if (action === "start") {
    assert(item?.status === "exited", "Container did not exit");
    assert.deepEqual(
      item,
      { ...old, status: "exited", finishedAt: item.finishedAt },
      "Container replacement",
    );
    if (old.status === "exited")
      assert(
        nanos(item.finishedAt) > nanos(old.finishedAt),
        "Stop did not advance",
      );
  } else {
    assert(action === "remove" && old && !item, "Container still exists");
  }
}

function changedImage(action, role, run, before, after, output) {
  const sibling = action === "import" || role === "sibling";
  const old = before.find((i) => i.sibling === sibling);
  const item = after.find((i) => i.sibling === sibling);
  assert.deepEqual(
    after.filter((i) => i !== item),
    before.filter((i) => i !== old),
    "Sibling image changed",
  );
  if (action === "pull") {
    assert(
      !old && item?.tags.length === 0,
      "Expected the untagged pinned pull",
    );
  } else if (action === "import") {
    assert(!old && item, "Missing imported sibling");
    if (output !== undefined)
      assert.equal(output, item.id, "Import returned another ID");
  } else if (action === "retire") {
    assert(old && !item, "Image still exists");
  } else {
    const tag = run + ":" + (role ?? action);
    const tags =
      action === "untag"
        ? old.tags.filter((t) => t !== tag)
        : [...old.tags, tag].sort();
    if (action === "untag" && !tags.length && !item) return;
    assert.deepEqual(
      item,
      { ...old, tags, digests: item?.digests },
      "Unexpected tag effect",
    );
    if (old.tags.length && tags.length)
      assert.deepEqual(item.digests, old.digests, "Digest changed");
  }
}

export function verifyEffect(step, run, before, after, output) {
  const [action, role] = step.split("-");
  if (["create", "start", "remove"].includes(action)) {
    assert.deepEqual(after.images, before.images, "Image inventory changed");
    changedContainer(action, role, before.containers, after.containers, output);
  } else {
    assert.deepEqual(
      after.containers,
      before.containers,
      "Container inventory changed",
    );
    changedImage(action, role, run, before.images, after.images, output);
  }
}
