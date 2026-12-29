import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
  lstatSync,
  mkdirSync,
  readFileSync,
  readlinkSync,
  realpathSync,
  writeFileSync,
} from "node:fs";
import { hostname, userInfo } from "node:os";
import { join } from "node:path";
import process from "node:process";
import { strict as assert } from "node:assert";

const cli = "/usr/local/bin/docker";
const helper = cli + "-credential-desktop";
const binaries = "/Applications/Docker.app/Contents/Resources/bin/";
export const context = ["--context", "orbstack"];
export const hash = (data) => createHash("sha256").update(data).digest("hex");

// Only an exact, single-reference Docker miss proves absence. Reject
// timeouts, ambiguous output, unrelated references and other daemon errors.
export function missingImage(args, result) {
  if (
    result.error ||
    result.status !== 1 ||
    args.length !== 5 ||
    args[0] !== context[0] ||
    args[1] !== context[1] ||
    args[2] !== "image" ||
    args[3] !== "inspect" ||
    !["", "[]"].includes(result.stdout?.toString().trim())
  )
    return false;
  const message = result.stderr?.toString().trim();
  return ["Error", "Error response from daemon"].some(
    (prefix) => message === prefix + ": No such image: " + args[4],
  );
}

function command(path, args, options = {}) {
  const result = spawnSync(path, args, {
    timeout: 30000,
    maxBuffer: 32 * 1024 * 1024,
    env: { PATH: "/usr/bin:/bin:/usr/sbin:/sbin", HOME: userInfo().homedir },
    ...options,
  });
  if (path === cli && missingImage(args, result)) {
    const error = new Error("Image not found");
    error.code = "IMAGE_NOT_FOUND";
    throw error;
  }
  if (
    !result.error &&
    result.status === 1 &&
    path === cli &&
    args[2] === "image" &&
    args[3] === "rm" &&
    args[4] === "--no-prune" &&
    /conflict.*(?:must be forced|requires force)/i.test(
      result.stderr?.toString(),
    )
  ) {
    const error = new Error("Image removal refused without force");
    error.code = "IMAGE_REQUIRES_FORCE";
    throw error;
  }
  if (result.error || result.status !== 0)
    throw new Error(
      `Unable to verify or run ${path === cli ? args.slice(2, 4).join(" ") : path}`,
    );
  return result.stdout;
}

function identity(path) {
  const info = lstatSync(path, { bigint: true });
  return [info.dev, info.ino, info.ctimeNs].join(":");
}

function passiveState(home, socket) {
  const pids = command("/usr/bin/pgrep", [
    "-if",
    "^/Applications/OrbStack.app/Contents/MacOS/",
  ])
    .toString()
    .trim();
  assert.match(pids, /^\d+(?:\n\d+)*$/, "OrbStack is unavailable");
  const info = lstatSync(socket);
  assert(
    info.isSocket() &&
      info.uid === process.getuid() &&
      realpathSync(socket) === socket,
    "Unexpected OrbStack socket",
  );
  assert.equal(
    readlinkSync("/var/run/docker.sock"),
    join(home, ".docker/run/docker.sock"),
    "Desktop socket routing changed",
  );
  return {
    pids,
    socket: identity(socket),
    desktop: identity("/var/run/docker.sock"),
  };
}

function readSettings(home, expected) {
  assert.equal(hostname(), expected.hostname, "Wrong host");
  assert.equal(realpathSync(cli), binaries + "docker", "CLI routing changed");
  assert.equal(
    realpathSync(helper),
    binaries + "docker-credential-desktop",
    "Helper routing changed",
  );
  assert.equal(hash(readFileSync(cli)), expected.cliHash, "CLI changed");
  const config = readFileSync(join(home, ".docker/config.json"));
  assert.equal(
    hash(config),
    expected.configHash,
    "Docker configuration changed",
  );
  const { currentContext, credsStore } = JSON.parse(config);
  assert.equal(currentContext, "desktop-linux", "Default context changed");
  assert.equal(credsStore, "desktop", "Credential helper changed");
  return {
    cli: identity(cli),
    helper: identity(helper),
    helperHash: hash(readFileSync(helper)),
  };
}

function originalContext(home) {
  const inspect = (name) =>
    JSON.parse(
      command(cli, [
        "--context",
        name,
        "context",
        "inspect",
        name,
        "--format",
        "{{json .Endpoints.docker.Host}}",
      ]).toString(),
    );
  assert.equal(
    command(cli, ["context", "show"]).toString().trim(),
    "desktop-linux",
    "Default context changed",
  );
  assert.equal(
    inspect("desktop-linux"),
    "unix://" + join(home, ".docker/run/docker.sock"),
    "Desktop endpoint changed",
  );
  const endpoint = inspect("orbstack");
  assert.equal(
    endpoint,
    "unix://" + join(home, ".orbstack/run/docker.sock"),
    "OrbStack endpoint changed",
  );
  return endpoint;
}

// Construct just the local socket context. Never copy credentials or invoke
// Docker Desktop's helper for the anonymous, pinned pull.
function privateContext(folder, endpoint, create) {
  const directory = join(folder, "contexts/meta", hash("orbstack"));
  const files = [
    [join(folder, "config.json"), "{}"],
    [
      join(directory, "meta.json"),
      JSON.stringify({
        Name: "orbstack",
        Metadata: {},
        Endpoints: { docker: { Host: endpoint, SkipTLSVerify: false } },
      }),
    ],
  ];
  if (create) {
    mkdirSync(folder, { mode: 0o700 });
    mkdirSync(directory, { recursive: true, mode: 0o700 });
    for (const [path, data] of files)
      writeFileSync(path, data, { mode: 0o600, flag: "wx", flush: true });
  }
  for (const [path, data] of files) {
    assert.equal(realpathSync(path), path, "Unexpected private context path");
    assert.equal(readFileSync(path, "utf8"), data, "Private context changed");
  }
}

export function verifyBaseline(current, baseline) {
  for (const key of Object.keys(current)) {
    assert.deepEqual(
      current[key],
      baseline[key],
      `Changed Docker baseline field ${key}`,
    );
  }
}

function testMac(expected) {
  assert.equal(process.platform, "darwin", "Requires the test Mac");
  assert.equal(process.arch, "arm64", "Requires Apple silicon");
  assert.match(
    expected.engineId,
    /^[a-zA-Z0-9:_-]{8,128}$/,
    "Invalid engine pin",
  );
  assert.equal(hostname(), expected.hostname, "Wrong host");
  const hardware = JSON.parse(
    command("/usr/sbin/system_profiler", ["SPHardwareDataType", "-json"]),
  );
  assert.equal(
    hardware.SPHardwareDataType[0].machine_name,
    "MacBook Air",
    "Requires MacBook Air",
  );
}

export function connect(dir, expected, baseline, lock) {
  testMac(expected);
  const { homedir: home } = userInfo();
  const socket = join(home, ".orbstack/run/docker.sock");
  const folder = join(dir, "client");
  const host = () => ({
    ...passiveState(home, socket),
    ...readSettings(home, expected),
    endpoint: originalContext(home),
    expected,
    dir,
  });
  const pins = baseline ?? host();
  if (!baseline) privateContext(folder, pins.endpoint, true);
  const execute = (args, input) => {
    verifyBaseline(passiveState(home, socket), pins);
    privateContext(folder, pins.endpoint, false);
    return command(cli, [...context, ...args], {
      env: {
        HOME: folder,
        DOCKER_CONFIG: folder,
        PATH: "/usr/bin:/bin:/usr/sbin:/sbin",
      },
      stdio: ["pipe", "pipe", "pipe", lock],
      input,
      timeout: args[0] === "pull" ? 120000 : 30000,
    });
  };
  const docker = guardedCommand(execute, expected.engineId);
  const guard = () => {
    verifyBaseline(host(), pins);
    const endpoint = docker([
      "context",
      "inspect",
      "orbstack",
      "--format",
      "{{json .Endpoints.docker.Host}}",
    ]);
    assert.equal(JSON.parse(endpoint), pins.endpoint, "Test endpoint changed");
    assert.equal(
      docker(["info", "--format", "{{.ID}}"]).toString().trim(),
      expected.engineId,
      "Engine changed",
    );
  };
  guard();
  return { docker, guard, pins };
}

// inventoryDocker handles individual command failures. Latch the first error
// so its best-effort reads cannot continue on a lost or changed engine.
// Exact negative image lookups and explicit no-force refusals allow the
// provider to complete verification on the same engine.
export function guardedCommand(execute, engineId) {
  let failure;
  return (args, input) => {
    if (failure) throw failure;
    try {
      const result = execute(args, input);
      if (args[0] === "info")
        assert.equal(result.toString().trim(), engineId, "Engine changed");
      return result;
    } catch (error) {
      if (!["IMAGE_REQUIRES_FORCE", "IMAGE_NOT_FOUND"].includes(error.code))
        failure = error;
      throw error;
    }
  };
}
