import { Buffer } from "node:buffer";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { homedir } from "node:os";
import process from "node:process";
import { createInterface } from "node:readline";
import { isDeepStrictEqual } from "node:util";
import { fixture } from "./cache-fixture.mjs";

const uuid = /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i;

function requireValid(condition) {
  if (!condition) throw new Error("Invalid rehearsal request");
}

function reviewedScan(f, created) {
  const report = f.scan();
  for (const row of report.entries.filter((row) => row.approval)) {
    const proof = created.get(row.target);
    requireValid(
      proof &&
        proof.targetId === row.approval.targetId &&
        proof.rootId === row.approval.rootId,
    );
  }

  const count = report.entries.filter((row) => row.approval).length;
  process.stderr.write(`Rehearsal: ${count} eligible\n`);
  return { token: randomUUID(), report };
}

function validateRequest(request, created) {
  const { operation } = request;
  const allowed =
    operation === "scan"
      ? ["operation", "requestID"]
      : ["operation", "requestID", "token", "id", "targets", "index"];
  requireValid(Object.keys(request).every((key) => allowed.includes(key)));
  if (operation === "scan") return;
  const { id, targets, index } = request;
  requireValid(
    typeof id === "string" &&
      uuid.test(id) &&
      Array.isArray(targets) &&
      targets.every((path) => created.has(path)),
  );
  requireValid(
    Number.isSafeInteger(index) && index >= 0 && index < targets.length,
  );
}

// This worker creates its own temporary HOME. No command, config, project,
// or report is ever accepted over the app's pipes.
async function session() {
  const f = fixture(
    { after: (cleanup) => process.once("exit", cleanup) },
    "separate",
  );
  Object.assign(process.env, f.env);
  requireValid(homedir() === f.env.HOME);
  const { prepareCacheBatch } = await import("../dist/maintenance/cleanup.js");
  const original = JSON.parse(readFileSync(f.file, "utf8"));
  const created = new Map(
    original.entries
      .filter((row) => row.approval)
      .map((row) => [row.target, row.approval]),
  );
  const config = readFileSync(f.configPath);
  const issued = new Set();
  let review;
  process.stderr.write(`Fixture: ${f.env.HOME}\n`);
  return (request) => {
    const { requestID, operation } = request;
    validateRequest(request, created);
    requireValid(readFileSync(f.configPath).equals(config));
    if (operation === "scan") {
      review = undefined;
      review = reviewedScan(f, created);
      return {
        requestID,
        token: review.token,
        report: Buffer.from(JSON.stringify(review.report)).toString("base64"),
      };
    }
    requireValid(
      operation === "perform" && review && request.token === review.token,
    );
    const { id, targets, index } = request;
    if (!review.selection) {
      requireValid(index === 0 && !issued.has(id.toLowerCase()));
      const batch = prepareCacheBatch(review.report, targets, f.configPath);
      review.selection = { batch, id, targets, index: 0 };
      issued.add(id.toLowerCase());
    }
    const current = review.selection;
    requireValid(
      current.id === id &&
        current.index === index &&
        isDeepStrictEqual(current.targets, targets),
    );
    current.index++;
    const { target, status } = current.batch.next(targets[index]);
    process.stderr.write(
      `Rehearsal: ${index + 1}/${targets.length} ${status}\n`,
    );
    return { requestID, target, status };
  };
}

async function serve() {
  requireValid(process.argv.length === 2);
  const handle = await session();
  const seen = new Set();
  for await (const line of createInterface({ input: process.stdin })) {
    let requestID = null;
    try {
      const request = JSON.parse(line);
      requireValid(
        typeof request?.requestID === "string" && uuid.test(request.requestID),
      );
      requestID = request.requestID;
      requireValid(!seen.has(requestID.toLowerCase()));
      seen.add(requestID.toLowerCase());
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
