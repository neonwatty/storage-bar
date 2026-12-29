import { checkBatch, checkStatusScope } from "./status-scope.js";
import { object } from "./config.js";
import { check, fields, text, unique, uuid } from "./status-json.js";
import { requiredVersion, targets, type Version } from "./status-targets.js";

// Same rehearsal limit as ImageReviewClock. Never used for routine reads.
const maximumFixtureOffset = 3_888_000_000;

const outcomes = new Set([
  "removed",
  "held",
  "alreadyRemoved",
  "failed",
  "unverified",
  "notRun",
]);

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

function parseReceipts(version: Version, rows: unknown, now: number) {
  check(Array.isArray(rows));
  const ids = new Set<string>();
  const requests = new Set<string>();
  return rows.map((value) => {
    const linked = version === 6 && Object.hasOwn(object(value), "requestID");
    const row = fields(value, [
      "id",
      "date",
      "results",
      ...(linked ? ["requestID"] : []),
    ]);
    const context: { requestID?: string } = {};
    if (linked) {
      const requestID = text(row.requestID);
      check(uuid.test(requestID));
      unique(requests, requestID.toLowerCase());
      context.requestID = requestID;
    }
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
        if (item.resource === "container" || item.resource === "image")
          check(status !== "alreadyRemoved");
        const detail = item.detail === null ? null : text(item.detail);
        check(
          (detail === null) ===
            (status === "removed" || status === "alreadyRemoved"),
        );
        return { status, detail };
      },
    );
    check(results.length > 0);
    return { id, date, results, ...context };
  });
}

function estimate({ resource, estimatedBytes }: Record<string, unknown>) {
  if (resource === "image") {
    check(estimatedBytes === null);
    return null;
  }
  if (resource === "container" && estimatedBytes === null) return null;
  return integer(estimatedBytes);
}

function parseCandidates(version: Version, rows: unknown, seen: Set<string>) {
  return targets(
    version,
    rows,
    seen,
    ["estimatedBytes", "idleDays"],
    (item) => ({
      estimatedBytes: estimate(item),
      idleDays: integer(item.idleDays),
    }),
  );
}

type Candidate = ReturnType<typeof parseCandidates>[number];

function verifyCoverage(rows: Candidate[], held: { target: string }[]) {
  const covered = new Set<string>();
  const labels = new Set<string>();
  const docker = rows.some((row) => !row.target.startsWith("/"));
  for (const item of rows) {
    check(docker !== item.target.startsWith("/"));
    if (item.name) unique(labels, item.name);
    for (const ref of [...(item.tags ?? []), ...(item.digests ?? [])])
      unique(labels, ref);
    if (!item.covered) continue;
    const child = ({ target }: { target: string }) =>
      target.startsWith(item.target + "/");
    const outputs = rows.filter(child);
    // Caches Only allows these alternatives to be selected together.
    checkBatch(outputs);
    const expected = new Set(item.covered);
    check(!held.some(child) && outputs.length === expected.size);
    for (const row of outputs) {
      check(row.resource === "generated-output" && expected.has(row.target));
      unique(covered, row.target);
    }
  }
  return rows.filter((row) => !covered.has(row.target));
}

function review(value: unknown, candidates: Candidate[]) {
  const row = fields(value, ["observationID", "policyFingerprint", "engine"]);
  const observationID = text(row.observationID);
  const policyFingerprint = text(row.policyFingerprint);
  const engine = text(row.engine);
  check(uuid.test(observationID) && /^[0-9a-f]{64}$/.test(policyFingerprint));
  return { observationID, policyFingerprint, engine, candidates };
}

function header(value: unknown, clock: number, explicit: boolean) {
  const snapshot = object(value);
  const version = snapshot.schemaVersion;
  check(
    version === 1 ||
      version === 2 ||
      version === 3 ||
      version === 4 ||
      version === 5 ||
      (explicit && version === 6),
  );
  const keys = ["schemaVersion", "observedAt", "freeBytes", "held", "receipts"];
  keys.push(...(version >= 5 ? ["review", "candidates"] : ["ready"]));
  const fixture: { fixtureOffsetMilliseconds?: number } = {};
  if (
    explicit &&
    version >= 5 &&
    Object.hasOwn(snapshot, "fixtureOffsetMilliseconds")
  ) {
    keys.push("fixtureOffsetMilliseconds");
    const offset = integer(snapshot.fixtureOffsetMilliseconds);
    check(offset <= maximumFixtureOffset);
    fixture.fixtureOffsetMilliseconds = offset;
  }
  const now = clock + (fixture.fixtureOffsetMilliseconds ?? 0);
  return { row: fields(value, keys), version, now, fixture } as const;
}

export function decode(value: unknown, clock: number, explicit: boolean) {
  const { row, version, now, fixture } = header(value, clock, explicit);
  // A relaunched image fixture starts at offset zero until its first scan.
  // Keep prior receipts readable offline, without extending inventory freshness.
  const offlineFixture =
    row.observedAt === null && fixture.fixtureOffsetMilliseconds !== undefined;
  const receipts = parseReceipts(
    version,
    row.receipts,
    offlineFixture ? clock + maximumFixtureOffset : now,
  );
  const seen = new Set<string>();
  const candidates = parseCandidates(
    version,
    version >= 5 ? row.candidates : row.ready,
    seen,
  );
  for (const { target } of candidates)
    check(!/[\p{Cf}\p{Zl}\p{Zp}]/u.test(target));
  const results = receipts.flatMap((row) => row.results);
  const held = targets(
    version,
    row.held,
    seen,
    ["reason"],
    (item) => ({ reason: text(item.reason) }),
    true,
  );
  if (version < 5)
    check(version === requiredVersion([...candidates, ...held, ...results]));
  if (fixture.fixtureOffsetMilliseconds !== undefined) {
    check(
      [...candidates, ...held, ...results].every(
        (row) => !row.target.startsWith("/"),
      ),
    );
  }
  const ready = version >= 5 ? verifyCoverage(candidates, held) : candidates;
  checkStatusScope(ready, held, receipts);
  const base = { version, receipts, now, fixture };
  if (row.observedAt === null) {
    check(row.freeBytes === null && seen.size === 0);
    if (version >= 5) check(row.review === null);
    return { ...base, inventory: null };
  }
  const observedAt = timestamp(row.observedAt, now);
  const freeBytes = integer(row.freeBytes);
  const context = version >= 5 ? review(row.review, candidates) : null;
  return {
    ...base,
    inventory: { observedAt, freeBytes, ready, held, review: context },
  };
}
