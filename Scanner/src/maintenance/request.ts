import { createHash, randomUUID } from "node:crypto";
import {
  closeSync,
  constants,
  fstatSync,
  lstatSync,
  openSync,
  writeSync,
  type BigIntStats,
} from "node:fs";
import { basename, dirname, join, resolve } from "node:path";
import { setTimeout } from "node:timers/promises";
import { isDeepStrictEqual } from "node:util";
import { dayMs } from "./model.js";
import type { ProposalRequest, propose } from "./proposal.js";
import { readPrivateFile, snapshotResult } from "./status.js";
import { check, parseJSON } from "./status-json.js";
import { decode } from "./status-snapshot.js";

type Proposal = Extract<ReturnType<typeof propose>, { selection: unknown }>;
type Receipt = ReturnType<typeof decode>["receipts"][number];

function unavailable(reason: string) {
  return { schemaVersion: 1, status: "unavailable", reason };
}

function privatePipe(info: BigIntStats) {
  check(info.isFIFO() && info.uid === BigInt(process.geteuid!()));
  check(info.nlink === 1n && (info.mode & 0o7777n) === 0o600n);
}

// Send only to an existing, private FIFO with a reader.
// Never create, replace or truncate a file next to an arbitrary snapshot.
function send(snapshot: string, message: Buffer) {
  const pipe = join(dirname(snapshot), "review.fifo");
  const before = lstatSync(pipe, { bigint: true });
  privatePipe(before);
  const fd = openSync(
    pipe,
    constants.O_WRONLY | constants.O_NONBLOCK | constants.O_NOFOLLOW,
  );
  try {
    const opened = fstatSync(fd, { bigint: true });
    // A competing writer changes FIFO ctime. Check identity and permissions
    // again on the open descriptor before the one atomic write.
    privatePipe(opened);
    check(before.dev === opened.dev && before.ino === opened.ino);
    check(writeSync(fd, message) === message.length);
  } finally {
    closeSync(fd);
  }
}

function identity(
  row: Proposal["selection"][number] | Receipt["results"][number],
) {
  const { resource, target, name, covered, tags, digests } = row;
  return { resource, target, name, covered, tags, digests };
}

function matches(proposal: Proposal, receipt: Receipt) {
  return isDeepStrictEqual(
    receipt.results.map(identity),
    proposal.selection.map(identity),
  );
}

function readLatest(file: string) {
  try {
    return readPrivateFile(file);
  } catch {
    // An atomic publication can replace the snapshot during the first read.
    // Retry once with all of the same file and directory checks.
    return readPrivateFile(file);
  }
}

interface Waiting {
  file: string;
  original: string;
  id: string;
  expires: number;
  proposal: Proposal;
  previous: Set<string>;
}

async function waitForResult(waiting: Waiting) {
  const { file, original, id, expires, proposal, previous } = waiting;
  let busy = false;
  const deadline = performance.now() + Math.min(120_000, expires - Date.now());
  const remaining = () =>
    Math.min(expires - Date.now(), deadline - performance.now());
  for (let left = remaining(); left > 0; left = remaining()) {
    await setTimeout(Math.min(left, 250));
    // A process suspension or a slow read can cross the deadline. History
    // remains available independently of this request's waiting window.
    if (remaining() <= 0) break;
    const source = readLatest(file);
    if (remaining() <= 0) break;
    if (source === original && !busy) continue;
    const value = parseJSON(source);
    const current = decode(value, Date.now(), true);
    check(current.version === 6);
    const linked = current.receipts.find(
      (row) => row.requestID?.toLowerCase() === id,
    );
    if (linked) {
      check(
        !previous.has(linked.id.toLowerCase()) && matches(proposal, linked),
      );
      const result = snapshotResult(value, Date.now(), linked.id, true);
      if (remaining() <= 0) break;
      return result;
    }
    if (current.receipts.some((row) => !previous.has(row.id.toLowerCase())))
      return unavailable("selectionChanged");
    if (current.inventory) return unavailable("observationChanged");
    // CacheRunner clears inventory during a batch or scan. Only a linked
    // receipt can resolve this request, including after interrupted recovery.
    busy = true;
  }
  return unavailable(busy ? "outcomeUnknown" : "requestExpired");
}

async function submit(
  file: string,
  request: ProposalRequest,
  expectedSnapshot?: string,
) {
  check(basename(file) === "status.json");
  const original = readPrivateFile(file);
  if (expectedSnapshot !== undefined && original !== expectedSnapshot)
    return unavailable("observationChanged");
  const value = parseJSON(original);
  const now = Date.now();
  const state = decode(value, now, true);
  if (state.version !== 6) return unavailable("unsupported");
  const proposal = snapshotResult(value, now, request, true);
  if (!("selection" in proposal)) return proposal;
  const candidates = state.inventory?.review?.candidates;
  check(candidates);
  const id = randomUUID();
  const remaining = Date.parse(proposal.observedAt) + dayMs - state.now;
  const expires = now + Math.min(remaining, 120_000);
  if (expires <= Date.now()) return unavailable("stale");
  // Bind every field, including policy, engine, identities, coverage,
  // references, estimates and fixture clock, to the bytes the app published.
  const digest = createHash("sha256").update(original).digest("hex");
  const indices = proposal.selection.map((item) =>
    candidates.findIndex((candidate) => candidate.target === item.target),
  );
  const effects = proposal.selection.map((item) => item.expectedEffect);
  const message = Buffer.from(
    JSON.stringify([1, id, expires, digest, indices, effects]) + "\n",
  );
  if (message.length > 512) return unavailable("requestTooLarge");
  try {
    send(file, message);
  } catch {
    return unavailable("reviewUnavailable");
  }
  return waitForResult({
    file,
    original,
    id,
    expires,
    proposal,
    previous: new Set(state.receipts.map((row) => row.id.toLowerCase())),
  });
}

/** Request review. The app alone can authorize, claim, dispatch and verify. */
export async function requestCleanup(
  snapshot: string,
  request: ProposalRequest,
  expectedSnapshot?: string,
  requireRemoval = false,
): Promise<number> {
  try {
    const result = await submit(resolve(snapshot), request, expectedSnapshot);
    console.log(JSON.stringify(result));
    if (result.status !== "found" || !("receipt" in result)) return 2;
    if (
      requireRemoval &&
      result.receipt.results.some((row) => row.status !== "removed")
    )
      return 2;
    return 0;
  } catch {
    console.log(JSON.stringify(unavailable("invalid")));
    return 2;
  }
}
