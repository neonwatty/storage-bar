import { strict as assert } from "node:assert";
import { inventoryDocker } from "../../dist/maintenance/docker.js";
import { context } from "./host.mjs";

// Docker Official Image busybox:1.37.0, Linux arm64/v8 manifest and config.
export const digest =
  "sha256:049bef498eca568213ceea298e0548f7c0fdf95aa5fd4e5e69688b8fc4b723a4";
const config =
  "sha256:a820ce839666adbdb54a031b78aee98577c9156cafbe011c8fd0589b12ead7f5";
export const source = "docker.io/library/busybox@" + digest;
export const empty = { images: [], containers: [] };
export const runLabel = "storagebar.fixture";
export const disposable = "maintenance.disposable";

function list(docker, args) {
  return [
    ...new Set(docker(args).toString().split(/\s+/).filter(Boolean)),
  ].sort();
}

function verifyOtherResources(docker) {
  assert.deepEqual(
    list(docker, ["volume", "ls", "-q"]),
    [],
    "Unexpected volume",
  );
  assert.deepEqual(
    list(docker, ["network", "ls", "--format", "{{.Name}}"]),
    ["bridge", "host", "none"],
    "Unexpected network",
  );
  const cache = docker(["system", "df", "--format", "{{json .}}"])
    .toString()
    .trim()
    .split("\n")
    .map((row) => JSON.parse(row))
    .filter((row) => row.Type === "Build Cache");
  assert(
    cache.length === 1 && String(cache[0].TotalCount) === "0",
    "Unexpected or unavailable build cache",
  );
}

function refs(value) {
  if (value === null) return [];
  assert(
    Array.isArray(value) && value.every((name) => typeof name === "string"),
    "Missing image references",
  );
  return value.toSorted();
}

export function image(docker, id, run, reference = id) {
  assert.match(id, /^sha256:[a-f0-9]{64}$/, "Image ID unavailable");
  const items = JSON.parse(docker(["image", "inspect", reference]));
  assert.equal(items.length, 1, "Image inspection ambiguous");
  const [item] = items;
  assert.equal(item.Id, id, "Image replaced");
  assert(
    item.Os === "linux" && item.Architecture === "arm64",
    "Wrong platform",
  );
  const digests = refs(item.RepoDigests);
  // The containerd image store can repeat a digest in both fields.
  // Keep it as a required reference exactly once, never as a mutable tag.
  const tags = refs(item.RepoTags).filter((tag) => !digests.includes(tag));
  const layers = item.RootFS.Layers;
  assert.equal(layers.length, 1, "Expected one BusyBox layer");
  assert.match(layers[0], /^sha256:[a-f0-9]{64}$/, "Missing image layer");
  const sibling = item.Config?.Labels?.[runLabel] === run;
  if (sibling) {
    assert.deepEqual(tags, [run + ":sibling"], "Unknown sibling tag");
    assert(
      digests.every((ref) => ref === run + "@" + id),
      "Unexpected sibling digest",
    );
  } else {
    assert([digest, config].includes(id), "Unpinned local image ID");
    assert(
      tags.every((tag) => [run + ":base", run + ":alias"].includes(tag)),
      "Unknown image tag",
    );
    const pinned = digests.filter((ref) =>
      ["busybox@" + digest, "library/busybox@" + digest, source].includes(ref),
    );
    assert(
      pinned.length === 1 &&
        digests.every((ref) => ref === pinned[0] || ref === run + "@" + digest),
      "Registry digest mismatch",
    );
  }
  return { id, tags, digests, layers, sibling };
}

export function labels(run, role) {
  return {
    [runLabel]: run,
    ...(role === "plain" ? {} : { [disposable]: "true" }),
  };
}

export function container(docker, id, run, images) {
  assert.match(id, /^[a-f0-9]{64}$/, "Container ID unavailable");
  const [item] = JSON.parse(docker(["container", "inspect", id]));
  const { Config: cfg, State: state, HostConfig: host } = item;
  assert.equal(item.Id, id, "Container replaced");
  const role = ["first", "second", "plain", "reference"].find(
    (name) => item.Name === "/" + run + "-" + name,
  );
  assert(role, "Unknown container");
  assert.deepEqual(cfg.Labels, labels(run, role), "Ownership changed");
  const parent = images.find((i) => i.sibling === (role === "reference"));
  assert(
    parent && item.Image === parent.id && cfg.Image === parent.id,
    "Changed container image",
  );
  assert.deepEqual(cfg.Cmd, ["/bin/true"], "Unexpected command");
  assert(
    !cfg.Entrypoint?.length &&
      host.Privileged === false &&
      host.AutoRemove === false &&
      host.ReadonlyRootfs === true,
    "Unsafe container",
  );
  assert.deepEqual(item.Mounts, [], "Unexpected mount");
  assert(
    host.NetworkMode === "none" &&
      host.PublishAllPorts === false &&
      Object.keys(host.PortBindings ?? {}).length === 0,
    "Unexpected network",
  );
  assert.equal(host.RestartPolicy.Name, "no", "Unexpected restart policy");
  assert(
    ["created", "exited"].includes(state.Status) &&
      state.Running === false &&
      state.ExitCode === 0,
    "Container is running or failed",
  );
  if (state.Status === "exited") {
    assert.match(
      state.FinishedAt,
      /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{1,9})?Z$/,
      "Missing stop time",
    );
    assert(Date.parse(state.FinishedAt) > 0, "Invalid stop time");
  }
  return {
    id,
    role,
    name: item.Name,
    labels: cfg.Labels,
    image: item.Image,
    status: state.Status,
    finishedAt: state.FinishedAt,
  };
}

function knownIds(kind, ids, inventory, step) {
  const known = inventory[kind + "s"].map((i) => i.id);
  const added = ids.filter((id) => !known.includes(id));
  if (!added.length) return;
  const creating =
    kind === "image"
      ? ["pull", "import"].includes(step)
      : step?.startsWith("create-");
  assert(creating && added.length === 1, "Unexpected Docker resource");
  if (step === "pull")
    assert([digest, config].includes(added[0]), "Unexpected pull ID");
}

export function inspect({ docker, guard }, { run, inventory }, step) {
  guard();
  verifyOtherResources(docker);
  const ids = (kind) =>
    list(docker, [kind, "ls", "--all", "--no-trunc", "--format", "{{.ID}}"]);
  const imageIds = ids("image");
  const containerIds = ids("container");
  knownIds("image", imageIds, inventory, step);
  knownIds("container", containerIds, inventory, step);
  const images = imageIds.map((id) => image(docker, id, run));
  assert(
    new Set(images.map((i) => i.sibling)).size === images.length,
    "Ambiguous image",
  );
  if (images.length === 2)
    assert.deepEqual(
      images[0].layers,
      images[1].layers,
      "Sibling layer changed",
    );
  const containers = containerIds.map((id) =>
    container(docker, id, run, images),
  );
  assert(
    new Set(containers.map((c) => c.role)).size === containers.length,
    "Ambiguous container",
  );
  assert.deepEqual(ids("container"), containerIds, "Container list changed");
  assert.deepEqual(ids("image"), imageIds, "Image list changed");
  guard();
  return { images, containers };
}

export function compareScanner(client, inventory, previous) {
  const { docker, guard, pins } = client;
  guard();
  const result = inventoryDocker(
    { orbStack: true, stoppedDays: 7 },
    (program, args) => {
      assert.equal(program, "docker");
      assert.deepEqual(args.slice(0, 2), context);
      return { status: 0, output: docker(args.slice(2)).toString() };
    },
    Date.now(),
    previous,
  );
  guard();
  assert.deepEqual(result.issues, [], "Scanner inventory incomplete");
  const history = result.dockerHistory;
  assert.equal(
    history.engineId,
    pins.expected.engineId,
    "Scanner engine changed",
  );
  const { containers, images } = inventory;
  assert.equal(
    history.objects.length,
    containers.length + images.length,
    "Scanner inventory changed",
  );
  verifyStops(containers, result.entries);
  for (const item of images) {
    const row = history.objects.find((row) => row.id === item.id);
    const referenced = containers.some((c) => c.image === item.id);
    if (
      referenced &&
      previous?.objects.some(
        (old) => old.id === item.id && old.state === "unreferenced",
      )
    )
      assert.equal(
        row?.since,
        history.observedAt,
        "Stopped reference did not reset image history",
      );
    assert(
      row?.state === (referenced ? "referenced" : "unreferenced") &&
        row.review === false,
      "Unexpected image history",
    );
  }
  return { entries: result.entries, history };
}

function verifyStops(containers, entries) {
  for (const item of containers) {
    const row = entries.find(
      (row) => row.target === item.name + " (" + item.id + ")",
    );
    assert(
      row?.decision === "hold" &&
        row.finishedAt === item.finishedAt &&
        row.lastActivityAt === new Date(item.finishedAt).toISOString(),
      "Expected a fresh stop hold",
    );
    assert(
      row.reasons.includes("Stopped fewer than 7 days ago"),
      "Missing fresh stop hold",
    );
    if (item.role === "plain")
      assert(
        row.reasons.includes("Container is not labeled disposable"),
        "Missing opt-in hold",
      );
  }
}
