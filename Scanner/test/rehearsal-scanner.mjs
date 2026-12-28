import { readFileSync } from "node:fs";
import { homedir } from "node:os";
import process from "node:process";
import { createInterface } from "node:readline";
import { fixture } from "./cache-fixture.mjs";

function requireValid(condition) {
  if (!condition) throw new Error("Invalid rehearsal request");
}

function verifyProjects(entries, created) {
  const eligible = entries.filter((row) => row.approval);
  for (const row of eligible) {
    const proof = created.get(row.target);
    requireValid(
      proof &&
        proof.targetId === row.approval.targetId &&
        proof.rootId === row.approval.rootId,
    );
  }
  process.stderr.write(`Rehearsal: ${eligible.length} eligible\n`);
}

// Set HOME and the fixture commands before loading scanner modules, which
// capture the process environment at import time.
async function session() {
  const f = fixture(
    { after: (cleanup) => process.once("exit", cleanup) },
    "separate",
  );
  Object.assign(process.env, f.env);
  delete process.env.STORAGEBAR_SCAN_REPORT_DIRECTORY;
  requireValid(homedir() === f.env.HOME);
  const { createCacheSession } =
    await import("../dist/maintenance/cache-session.js");
  const original = JSON.parse(readFileSync(f.file, "utf8"));
  const created = new Map(
    original.entries
      .filter((row) => row.approval)
      .map((row) => [row.target, row.approval]),
  );
  const config = readFileSync(f.configPath);
  let dispatch = createCacheSession(f.configPath, (entries) =>
    verifyProjects(entries, created),
  );
  process.stderr.write(`Fixture: ${f.env.HOME}\n`);
  return (request) => {
    // A failed guard retires this session, even if its policy is restored later.
    try {
      requireValid(dispatch && readFileSync(f.configPath).equals(config));
    } catch (error) {
      dispatch = undefined;
      throw error;
    }
    if (request.operation === "perform") {
      requireValid(
        Array.isArray(request.targets) &&
          request.targets.every((path) => created.has(path)),
      );
    }
    const reply = dispatch(request);
    if (reply.status) {
      process.stderr.write(
        `Rehearsal: ${request.index + 1}/${request.targets.length} ${reply.status}\n`,
      );
    }
    return reply;
  };
}

async function serve() {
  requireValid(process.argv.length === 2);
  const handle = await session();
  for await (const line of createInterface({ input: process.stdin })) {
    let requestID = null;
    try {
      const request = JSON.parse(line);
      if (typeof request?.requestID === "string") requestID = request.requestID;
      process.stdout.write(JSON.stringify(handle(request)) + "\n");
    } catch {
      process.stdout.write(JSON.stringify({ requestID, error: true }) + "\n");
    }
  }
}

process.on("SIGTERM", () => process.exit(1));
process.on("SIGINT", () => process.exit(1));
process.stdout.on("error", () => process.exit(1));
try {
  await serve();
} catch {
  process.stderr.write("Unable to run isolated fixture scanner\n");
  process.exitCode = 1;
}
