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
import { basename, dirname, join, resolve } from "node:path";
import { parseArgs } from "node:util";
import { object } from "./config.js";
import { parseJSON } from "./status-json.js";
import { dayMs } from "./model.js";

const defaultPath = join(
  homedir(),
  "Library/Containers/me.neonwatty.storagebar/Data/Library/Application Support/StorageBar/CacheBatches/status.json",
);
const uuid = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
const outcomes = new Set([
  "removed",
  "held",
  "alreadyRemoved",
  "failed",
  "unverified",
  "notRun",
]);

function check(condition: unknown): asserts condition {
  if (!condition) throw new Error("Invalid status snapshot");
}

function fields(value: unknown, names: string[]) {
  const row = object(value);
  check(
    Object.keys(row).length === names.length &&
      names.every((name) => Object.hasOwn(row, name)),
  );
  return row;
}

function text(value: unknown): string {
  check(
    typeof value === "string" && value.trim() && !/[\p{Cc}\p{Cs}]/u.test(value),
  );
  return value;
}

function integer(value: unknown): number {
  check(typeof value === "number" && Number.isSafeInteger(value) && value >= 0);
  return value;
}

function timestamp(value: unknown, now: number) {
  const stamp = text(value);
  const time = Date.parse(stamp);
  check(time <= now && new Date(time).toISOString() === stamp);
  return stamp;
}

function unique(seen: Set<string>, key: string) {
  check(!seen.has(key));
  seen.add(key);
}

function targets<T>(
  version: 1 | 2,
  rows: unknown,
  seen: Set<string>,
  names: string[],
  parse: (row: Record<string, unknown>) => T,
  held = false,
) {
  check(Array.isArray(rows));
  return rows.map((value) => {
    const worktree = version === 2 && object(value).resource === "worktree";
    const row = fields(
      value,
      worktree ? ["resource", "target", ...names] : ["target", ...names],
    );
    const target = held ? row.target : text(row.target);
    // Keep exact Held paths as escaped JSON data. They carry no authority.
    check(typeof target === "string" && !/[\0\p{Cs}]/u.test(target));
    check(
      resolve(target) === target &&
        (worktree
          ? target !== "/"
          : [".next", ".next-local", "node_modules"].includes(
              basename(target),
            )),
    );
    unique(seen, target);
    return {
      ...(worktree ? { resource: "worktree" } : {}),
      target,
      ...parse(row),
    };
  });
}

function parseReceipts(version: 1 | 2, rows: unknown, now: number) {
  check(Array.isArray(rows));
  const ids = new Set<string>();
  return rows.map((value) => {
    const row = fields(value, ["id", "date", "results"]);
    const id = text(row.id);
    check(uuid.test(id));
    unique(ids, id.toLowerCase());
    const date = timestamp(row.date, now);
    const results = targets(
      version,
      row.results,
      new Set(),
      ["status", "detail"],
      (item) => {
        const status = text(item.status);
        check(outcomes.has(status));
        const detail = item.detail === null ? null : text(item.detail);
        check(
          (detail === null) ===
            (status === "removed" || status === "alreadyRemoved"),
        );
        return { status, detail };
      },
    );
    check(results.length > 0);
    return { id, date, results };
  });
}

function decode(value: unknown, now: number) {
  const row = fields(value, [
    "schemaVersion",
    "observedAt",
    "freeBytes",
    "ready",
    "held",
    "receipts",
  ]);
  const version = row.schemaVersion;
  check(version === 1 || version === 2);
  const receipts = parseReceipts(version, row.receipts, now);
  const seen = new Set<string>();
  const ready = targets(
    version,
    row.ready,
    seen,
    ["estimatedBytes", "idleDays"],
    (item) => ({
      estimatedBytes: integer(item.estimatedBytes),
      idleDays: integer(item.idleDays),
    }),
  );
  for (const { target } of ready) {
    check(!/[\p{Cf}\p{Zl}\p{Zp}]/u.test(target));
  }
  // Only Held paths may overlap an unverified attempt.
  for (const { results } of receipts) {
    for (const { target, status } of results) {
      if (status === "unverified") check(!seen.has(target));
    }
  }
  const held = targets(
    version,
    row.held,
    seen,
    ["reason"],
    (item) => ({
      reason: text(item.reason),
    }),
    true,
  );
  const hasCheckout = [
    ...ready,
    ...held,
    ...receipts.flatMap((r) => r.results),
  ].some((item) => item.resource === "worktree");
  check(hasCheckout === (version === 2));
  if (row.observedAt === null) {
    check(row.freeBytes === null && seen.size === 0);
    return { version, receipts, inventory: null };
  }
  const observedAt = timestamp(row.observedAt, now);
  const freeBytes = integer(row.freeBytes);
  return {
    version,
    receipts,
    inventory: { observedAt, freeBytes, ready, held },
  };
}

function unavailable(reason: string) {
  return { schemaVersion: 1, status: "unavailable", reason };
}

export function snapshotResult(value: unknown, now: number, id?: string) {
  const { version, receipts, inventory } = decode(value, now);
  if (id !== undefined) {
    const receipt = receipts.find(
      (row) => row.id.toLowerCase() === id.toLowerCase(),
    );
    return receipt
      ? { schemaVersion: version, status: "found", receipt }
      : unavailable("notFound");
  }
  const receiptIDs = receipts.map((row) => row.id);
  if (!inventory)
    return { ...unavailable("incomplete"), schemaVersion: version, receiptIDs };
  const { observedAt, freeBytes, held } = inventory;
  const fresh = now - Date.parse(observedAt) <= dayMs;
  const ready = fresh ? inventory.ready : [];
  return {
    schemaVersion: version,
    status: fresh ? "fresh" : "stale",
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

function readPrivateFile(file: string) {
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

function query(file: string, id?: string) {
  try {
    const value = parseJSON(readPrivateFile(resolve(file)));
    return snapshotResult(value, Date.now(), id);
  } catch (error) {
    const missing =
      error instanceof Error && "code" in error && error.code === "ENOENT";
    return unavailable(missing ? "missing" : "invalid");
  }
}

export function snapshotCommand(
  operation: "receipt" | "status",
  args: string[],
) {
  try {
    const { tokens, values } = parseArgs({
      args,
      tokens: true,
      options: { snapshot: { type: "string" }, id: { type: "string" } },
    });
    check(tokens.length === Object.keys(values).length);
    check(
      operation === "receipt"
        ? values.id && uuid.test(values.id)
        : values.id === undefined,
    );
    check(values.snapshot === undefined || values.snapshot.trim());
    const result = query(values.snapshot ?? defaultPath, values.id);
    console.log(JSON.stringify(result));
    return result.status === "fresh" || result.status === "found" ? 0 : 2;
  } catch {
    console.log(JSON.stringify(unavailable("invalidArguments")));
    return 1;
  }
}
