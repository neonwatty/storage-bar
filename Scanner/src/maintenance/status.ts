import {
  closeSync,
  constants,
  fstatSync,
  lstatSync,
  openSync,
  readFileSync,
  realpathSync,
  type BigIntStats,
} from "node:fs";
import { homedir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { parseArgs } from "node:util";
import { check, parseJSON, text, uuid } from "./status-json.js";
import { decode } from "./status-snapshot.js";
import { propose, type ProposalRequest } from "./proposal.js";
import { dayMs } from "./model.js";

const defaultPath = join(
  homedir(),
  "Library/Containers/me.neonwatty.storagebar/Data/Library/Application Support/StorageBar/CacheBatches/status.json",
);
function unavailable(reason: string) {
  return { schemaVersion: 1, status: "unavailable", reason };
}

export function snapshotResult(
  value: unknown,
  clock: number,
  request?: string | ProposalRequest,
  explicit = false,
) {
  const { version, receipts, inventory, now, fixture } = decode(
    value,
    clock,
    explicit,
  );
  if (typeof request === "string") {
    const receipt = receipts.find(
      (row) => row.id.toLowerCase() === request.toLowerCase(),
    );
    return receipt
      ? { schemaVersion: version, status: "found", ...fixture, receipt }
      : unavailable("notFound");
  }
  const receiptIDs = receipts.map((row) => row.id);
  if (!inventory)
    return { ...unavailable("incomplete"), schemaVersion: version, receiptIDs };
  const { observedAt, freeBytes, held } = inventory;
  const fresh = now - Date.parse(observedAt) <= dayMs;
  if (request) {
    if (!fresh) return unavailable("stale");
    if (!inventory.review) return unavailable("unsupported");
    return propose(request, { ...inventory.review, observedAt, ...fixture });
  }
  const ready = fresh ? inventory.ready : [];
  return {
    schemaVersion: version,
    status: fresh ? "fresh" : "stale",
    ...fixture,
    ...(fresh && inventory.review ? { review: inventory.review } : {}),
    observedAt,
    freeBytes,
    readyCount: ready.length,
    heldCount: held.length,
    ready,
    held,
    receiptIDs,
  };
}

function sameFile(a: BigIntStats, b: BigIntStats) {
  check(a.dev === b.dev && a.ino === b.ino && a.ctimeNs === b.ctimeNs);
}

export function readPrivateFile(file: string) {
  const folder = dirname(file);
  const dir = lstatSync(folder, { bigint: true });
  const owner = BigInt(process.geteuid!());
  check(
    dir.isDirectory() && dir.uid === owner && (dir.mode & 0o7777n) === 0o700n,
  );
  check(realpathSync.native(folder) === folder);
  const before = lstatSync(file, { bigint: true });
  check(before.isFile() && before.uid === owner && before.nlink === 1n);
  check((before.mode & 0o7777n) === 0o600n && before.size <= 16_777_216n);
  const fd = openSync(
    file,
    constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK,
  );
  try {
    sameFile(before, fstatSync(fd, { bigint: true }));
    const data = readFileSync(fd);
    sameFile(before, lstatSync(file, { bigint: true }));
    sameFile(dir, lstatSync(folder, { bigint: true }));
    check(realpathSync.native(folder) === folder);
    return new TextDecoder("utf-8", { fatal: true }).decode(data);
  } finally {
    closeSync(fd);
  }
}

function query(file: string | undefined, request?: string | ProposalRequest) {
  try {
    const value = parseJSON(readPrivateFile(resolve(file ?? defaultPath)));
    return snapshotResult(value, Date.now(), request, file !== undefined);
  } catch (error) {
    const missing =
      error instanceof Error && "code" in error && error.code === "ENOENT";
    return unavailable(missing ? "missing" : "invalid");
  }
}

export async function snapshotCommand(
  operation: "receipt" | "status" | "propose" | "request",
  args: string[],
) {
  try {
    const { tokens, values } = parseArgs({
      args,
      tokens: true,
      options: {
        snapshot: { type: "string" },
        id: { type: "string" },
        observation: { type: "string" },
        target: { type: "string", multiple: true },
      },
    });
    const { id, observation, target, snapshot } = values;
    const repeatedTargets = target ? target.length - 1 : 0;
    check(tokens.length === Object.keys(values).length + repeatedTargets);
    check(operation === "receipt" ? id && uuid.test(id) : id === undefined);
    check(snapshot === undefined || snapshot.trim());
    let request: string | ProposalRequest | undefined = id;
    if (operation === "propose" || operation === "request") {
      check(observation && uuid.test(observation) && target?.length);
      request = { observation, targets: target.map(text) };
      if (operation === "request") {
        check(snapshot);
        const { requestCleanup } = await import("./request.js");
        return requestCleanup(snapshot, request);
      }
    } else check(observation === undefined && target === undefined);
    const result = query(snapshot, request);
    console.log(JSON.stringify(result));
    return ["fresh", "found", "proposed"].includes(result.status) ? 0 : 2;
  } catch {
    console.log(JSON.stringify(unavailable("invalidArguments")));
    return 1;
  }
}
