import assert from "node:assert/strict";
import { Buffer } from "node:buffer";
import { execFileSync, spawnSync } from "node:child_process";
import { createHash, randomUUID } from "node:crypto";
import fs from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import process from "node:process";
import { URL, fileURLToPath, pathToFileURL } from "node:url";

// Exercise the same fixture payload and bootstrap order as the paired worker.
// HOME and all external commands point at the disposable project.
export function exercise(t, check) {
  const dir = fs.mkdtempSync(join(tmpdir(), "storage-tree-rehearsal-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  fs.symlinkSync(new URL("../dist", import.meta.url), join(dir, "dist"));
  fs.mkdirSync(join(dir, "test"));
  for (const name of ["cache-fixture.mjs", "pilot-projects.mjs"]) {
    fs.copyFileSync(new URL(name, import.meta.url), join(dir, "test", name));
  }
  fs.writeFileSync(join(dir, "test/worktree-sample"), "v1\n");
  const script = `
    import { setup } from ${JSON.stringify(import.meta.url)};
    const fixture = await setup();
    (${check})(fixture);
  `;
  execFileSync(process.execPath, ["--input-type=module", "--eval", script], {
    cwd: dir,
    env: { TMPDIR: dir },
    timeout: 30_000,
    stdio: ["ignore", "pipe", "pipe"],
  });
  const home = fs
    .readdirSync(dir)
    .find((name) => name.startsWith("storage-apply-"));
  assert.ok(home, "Keep private fixture data through worker shutdown");
  return join(dir, home);
}

function connection(send, directory) {
  const scan = () => {
    const reply = JSON.parse(
      send(JSON.stringify({ operation: "scan", requestID: randomUUID() })),
    );
    return {
      token: reply.token,
      report: JSON.parse(Buffer.from(reply.report, "base64")),
    };
  };
  function prepare(targets, id = randomUUID()) {
    const { token, report } = scan();
    const message = {
      operation: "perform",
      requestID: randomUUID(),
      token,
      id,
      targets,
      index: 0,
    };
    const line = JSON.stringify(message);
    const claim = join(directory, "cache-batch-" + id.toLowerCase() + ".used");
    const digest = createHash("sha256").update(line).digest("hex");
    fs.writeFileSync(claim, digest, { flag: "wx", mode: 0o600 });
    return {
      id,
      report,
      claim,
      first: () => JSON.parse(send(line)).status,
      next: (edit = {}) =>
        JSON.parse(
          send(
            JSON.stringify({
              ...message,
              index: 1,
              requestID: randomUUID(),
              ...edit,
            }),
          ),
        ).status,
    };
  }
  return { prepare, scan };
}

function verify(base, target) {
  const cli = fileURLToPath(
    new URL("../dist/maintenance/cli.js", import.meta.url),
  );
  const result = spawnSync(
    process.execPath,
    [
      cli,
      "verify",
      "--report",
      join(base, "plan.json"),
      "--bucket",
      "worktree",
      "--target",
      target,
    ],
    { encoding: "utf8", timeout: 10_000 },
  );
  assert.ok([0, 2].includes(result.status), result.stderr);
  const { results } = JSON.parse(result.stdout);
  assert.equal(results.length, 1);
  assert.equal(results[0].target, target);
  assert.equal(result.status, results[0].status === "verified" ? 0 : 2);
  return results[0].status;
}

export async function setup() {
  const file = pathToFileURL(join(process.cwd(), "test/pilot-projects.mjs"));
  const { prepareProjects } = await import(file);
  const guards = prepareProjects();
  const { pilotBridge } = await import("../dist/maintenance/pilot-bridge.js");
  const base = process.env.HOME;
  const project = join(base, "repo");
  const first = join(base, "fixture");
  const second = join(base, "second project");
  const output = join(first, ".next");
  const directory = join(base, "claims");
  fs.mkdirSync(directory, { mode: 0o700 });
  const registration = "storagebar-cache-batches-v1 fixture\n";
  fs.writeFileSync(join(directory, "cache-batches.pin"), registration, {
    mode: 0o600,
  });
  const connect = (fixture = true) =>
    connection(
      pilotBridge(
        directory,
        registration,
        process.ppid,
        ...(fixture ? guards : []),
      ),
      directory,
    );
  const git = (...args) =>
    execFileSync("/usr/bin/git", ["-C", project, ...args], {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"],
    }).trim();
  const registered = () =>
    git("worktree", "list", "--porcelain", "-z")
      .split("\0")
      .filter((s) => s.startsWith("worktree "))
      .map((s) => s.slice(9));
  return {
    assert,
    base,
    project,
    first,
    second,
    output,
    fs,
    git,
    join,
    connect,
    registered,
    verify: (target) => verify(base, target),
    ...connect(),
  };
}
