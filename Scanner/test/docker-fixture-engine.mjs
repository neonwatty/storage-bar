import assert from "node:assert/strict";
import { Buffer } from "node:buffer";
import {
  mkdtempSync,
  realpathSync,
  readFileSync,
  writeFileSync,
  rmSync,
  mkdirSync,
} from "node:fs";
import { execFileSync } from "node:child_process";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { gzipSync } from "node:zlib";
import { hash, verifyBaseline } from "../scripts/docker-fixtures/host.mjs";
import {
  digest,
  source,
  runLabel,
} from "../scripts/docker-fixtures/inspect.mjs";
import { session } from "../scripts/docker-fixtures/session.mjs";
import { withJournal } from "../scripts/docker-fixtures/store.mjs";

const raw = Buffer.from("synthetic layer");
const layer = "sha256:" + hash(raw);
const sibling = "sha256:" + "c".repeat(64);
const pins = {
  expected: {
    engineId: "fake-engine",
    configHash: "example",
    cliHash: "test",
    hostname: "fake",
  },
  socket: "test",
  pids: "42",
  endpoint: "unix:///test.socket",
  helperHash: "fixture",
};

function archive(dir) {
  const file = "blobs/sha256/" + hash(raw);
  mkdirSync(join(dir, "blobs/sha256"), { recursive: true });
  writeFileSync(join(dir, file), gzipSync(raw));
  writeFileSync(
    join(dir, "manifest.json"),
    JSON.stringify([{ Layers: [file] }]),
  );
  return execFileSync(
    "/usr/bin/tar",
    ["-cf", "-", "-C", dir, "manifest.json", file],
    { env: { COPYFILE_DISABLE: "1" } },
  );
}

function image(id, tag, run) {
  return {
    Id: id,
    Os: "linux",
    Architecture: "arm64",
    RepoTags: tag ? [tag] : [],
    RepoDigests: tag ? [] : ["busybox@" + digest],
    RootFS: { Layers: [layer] },
    Config: { Labels: run ? { [runLabel]: run } : {} },
  };
}

function create(engine, args) {
  assert.equal(args.at(-1), "/bin/true");
  assert.deepEqual(args.slice(2, 5), ["--pull", "never", "--name"]);
  assert.deepEqual(args.slice(6, 11), [
    "--network",
    "none",
    "--restart",
    "no",
    "--read-only",
  ]);
  const id = String(engine.containers.length + 1).padStart(64, "0");
  const labels = Object.fromEntries(
    args.flatMap((value, i) =>
      value === "--label" ? [args[i + 1].split("=")] : [],
    ),
  );
  const source = args.at(-2);
  assert(engine.images.some((i) => i.Id === source));
  engine.containers.push({
    Id: id,
    Name: "/" + args[5],
    Image: source,
    State: {
      Status: "created",
      Running: false,
      FinishedAt: "0001-01-01T00:00:00Z",
      ExitCode: 0,
    },
    Config: {
      Labels: labels,
      Image: source,
      Cmd: ["/bin/true"],
      Entrypoint: null,
    },
    HostConfig: {
      RestartPolicy: { Name: "no" },
      NetworkMode: "none",
      PortBindings: {},
      PublishAllPorts: false,
      Privileged: false,
      AutoRemove: false,
      ReadonlyRootfs: true,
    },
    Mounts: [],
  });
  return id;
}

function mutation(engine, args, input) {
  const [group, operation, key] = args;
  const target = args.at(-1);
  if (group === "pull") {
    assert.deepEqual(args, ["pull", "--platform", "linux/arm64", source]);
    engine.images.push(image(digest));
  } else if (group === "image" && operation === "tag") {
    engine.images.find((i) => i.Id === key).RepoTags.push(target);
  } else if (group === "image" && operation === "import") {
    assert.deepEqual(input, raw);
    engine.images.push(image(sibling, target, args[5].split("=")[1]));
    return sibling;
  } else if (operation === "create") return create(engine, args);
  else if (operation === "start") {
    const item = engine.containers.find((i) => i.Id === target);
    item.State.Status = "exited";
    item.State.FinishedAt = engine.nextStamp();
  } else if (operation === "rm" && group === "container") {
    assert.equal(args.length, 3);
    engine.containers = engine.containers.filter((i) => i.Id !== key);
    return key;
  } else if (operation === "rm" && group === "image") {
    assert.equal(key, "--no-prune");
    const selected = engine.images.find(
      (i) => i.Id === target || i.RepoTags.includes(target),
    );
    assert(selected && !engine.containers.some((c) => c.Image === selected.Id));
    engine.images = engine.images.filter((i) => i.Id !== target);
    for (const item of engine.images)
      item.RepoTags = item.RepoTags.filter((t) => t !== target);
  } else assert.fail("Unexpected Docker command " + args.join(" "));
  return "";
}

function inspect(engine, args) {
  const key = args.slice(0, 2).join(" ");
  switch (key) {
    case "context inspect":
      return JSON.stringify(engine.host.endpoint);
    case "info --format":
      return engine.host.expected.engineId;
    case "volume ls":
      return engine.volumes;
    case "network ls":
      return "none\nhost\nbridge";
    case "system df":
      return JSON.stringify({
        Type: "Build Cache",
        TotalCount: 0,
        Size: "0B",
        Reclaimable: "0B",
      });
    case "image ls":
      return engine.images.map((i) => i.Id).join("\n");
    case "container ls":
      return engine.containers.map((i) => i.Id).join("\n");
    case "image inspect": {
      const items = engine.images.filter(
        (i) =>
          i.Id === args[2] ||
          i.RepoTags.includes(args[2]) ||
          i.RepoDigests.includes(args[2]),
      );
      if (!items.length)
        throw Object.assign(new Error("No such image"), {
          code: "IMAGE_NOT_FOUND",
        });
      return JSON.stringify(items);
    }
    case "container inspect":
      if (args.includes("--format"))
        return engine.containers
          .map((i) =>
            [
              i.Id,
              i.Name,
              i.State.Status,
              i.State.FinishedAt,
              i.Config.Labels,
              i.Mounts,
              i.HostConfig.RestartPolicy.Name,
              0,
              i.Image,
            ]
              .map((x) => JSON.stringify(x))
              .join("\t"),
          )
          .join("\n");
      return JSON.stringify(engine.containers.filter((i) => i.Id === args[2]));
    case "image save":
      return archive(engine.dir);
  }
}

export function fixture(t) {
  const root = realpathSync(
    mkdtempSync(join(tmpdir(), "storagebar-docker-test-")),
  );
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const dir = join(root, "run");
  mkdirSync(dir, { mode: 0o700 });
  writeFileSync(join(dir, "expected.json"), JSON.stringify(pins.expected), {
    mode: 0o600,
  });
  const manifest = join(dir, "manifest.jsonl");
  let tick = 0;
  const engine = {
    dir,
    manifest,
    host: JSON.parse(JSON.stringify(pins)),
    images: [],
    containers: [],
    volumes: "",
    effects: [],
    nextStamp: () =>
      new Date(Date.now() - 2000)
        .toISOString()
        .replace("Z", "00000" + ++tick + "Z"),
    events: () =>
      readFileSync(manifest, "utf8")
        .trim()
        .split("\n")
        .map((line) => JSON.parse(line).record),
    run: (action) =>
      withJournal(dir, action === "preflight", (journal) =>
        session(client, dir, journal, action),
      ),
  };
  const client = {
    pins,
    guard() {
      engine.onGuard?.();
      verifyBaseline(engine.host, pins);
    },
    docker(args, input) {
      engine.onRead?.(args);
      const result = inspect(engine, args);
      if (result !== undefined) return result;
      const intent = engine.events().at(-1);
      assert.equal(intent.event, "intent");
      assert.deepEqual(intent.pending.args, args);
      engine.effects.push(args);
      engine.onDispatch?.(args);
      const output = mutation(engine, args, input);
      engine.onEffect?.(args);
      return engine.overrideResponse ?? output;
    },
  };
  engine.connect = () => client;
  return engine;
}
