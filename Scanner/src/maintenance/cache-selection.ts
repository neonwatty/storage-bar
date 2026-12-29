import { basename, isAbsolute, resolve } from "node:path";
import { isDeepStrictEqual } from "node:util";
import { type ConfigMode, object } from "./config.js";
import { historyFromPlan, validObservationTime } from "./history.js";
import { dayMs, type Entry } from "./model.js";
import { readReviewPlan } from "./review-plan.js";
import { beneath } from "./system.js";

export type WorktreeFixtures = ReadonlyMap<
  string,
  NonNullable<Entry["worktreeIdentity"]>
>;
export type WorktreeTarget = Entry & {
  resource: "worktree";
  project: string;
  worktreeIdentity: NonNullable<Entry["worktreeIdentity"]>;
};
export type CacheTarget = Entry & {
  resource: "generated-output";
  approval: NonNullable<Entry["approval"]>;
};
export type BatchTarget = CacheTarget | WorktreeTarget;
export type CacheStatus =
  "removed" | "held" | "alreadyRemoved" | "unverified" | "error";

export interface CacheScope {
  observed: number;
  configPath: string;
  mode: ConfigMode;
  worktreeFixtures: WorktreeFixtures | undefined;
  authorized: (() => boolean) | undefined;
  policy: string;
  engine: string;
}

function path(value: unknown): value is string {
  return (
    typeof value === "string" &&
    isAbsolute(value) &&
    resolve(value) === value &&
    value !== "/" &&
    !value.includes("\0")
  );
}

function available(e: Entry): e is CacheTarget {
  return (
    e.resource === "generated-output" &&
    e.decision === "candidate" &&
    e.action === "remove" &&
    !!e.approval
  );
}

function eligibleCaches(entries: Entry[], observed: number, now: number) {
  const age = now - observed;
  if (age < 0 || age > dayMs)
    throw new Error("Require a complete plan from the last 24 hours");
  const selected = entries.filter(available);
  const seen = new Set<string>();
  for (const { target, approval } of selected) {
    if (
      !path(target) ||
      !path(approval.root) ||
      !beneath(target, approval.root) ||
      target === approval.root ||
      !["node_modules", ".next", ".next-local"].includes(basename(target)) ||
      seen.has(target)
    )
      throw new Error("Invalid generated-output list");
    seen.add(target);
  }
  return selected;
}

export function manifest(input: unknown, now: number): CacheTarget[] {
  const { entries, observedAt } = readReviewPlan(input);
  const selected = eligibleCaches(
    entries as unknown as Entry[],
    Date.parse(observedAt),
    now,
  );
  if (!selected.length) throw new Error("No eligible generated output");
  return selected;
}

function validateProof(row: CacheTarget, observed: number) {
  const proof = row.approval;
  const activity = Date.parse(row.lastActivityAt ?? "");
  if (
    !path(row.project) ||
    !Number.isFinite(activity) ||
    activity > observed ||
    ![
      proof.rootId,
      proof.targetId,
      proof.fingerprint,
      proof.outputFingerprint,
      proof.head,
    ].every((s) => typeof s === "string" && s.length > 0)
  )
    throw new Error("Invalid generated-output evidence");
}

function reviewedCheckout(
  row: Entry,
  scope: CacheScope,
): row is WorktreeTarget {
  const proof = row.worktreeIdentity;
  const last = Date.parse(row.lastActivityAt ?? "");
  return (
    scope.mode === "batches" &&
    !!scope.authorized &&
    row.resource === "worktree" &&
    row.decision === "candidate" &&
    row.action === "remove" &&
    path(row.target) &&
    path(row.project) &&
    row.target !== row.project &&
    Number.isFinite(last) &&
    last <= scope.observed &&
    !!proof &&
    proof.branch.startsWith("refs/heads/") &&
    isDeepStrictEqual(scope.worktreeFixtures?.get(row.target), proof)
  );
}

function reviewedRows(
  entries: Entry[],
  targets: readonly string[],
  scope: CacheScope,
) {
  eligibleCaches(entries, scope.observed, Date.now());
  const requested = new Set(targets);
  const rows = entries.filter((row) => requested.has(row.target));
  const selected: BatchTarget[] = [];
  const identities = new Set<string>();
  for (const row of rows) {
    if (available(row)) {
      validateProof(row, scope.observed);
      identities.add(row.approval.targetId);
    } else if (reviewedCheckout(row, scope)) {
      if (targets.some((t) => t !== row.target && beneath(t, row.target)))
        throw new Error("A checkout already covers its generated outputs");
      identities.add(row.worktreeIdentity.rootId);
    } else throw new Error("Target is unavailable for this batch");
    selected.push(row);
  }
  if (
    !rows.length ||
    targets.length !== rows.length ||
    requested.size !== rows.length ||
    identities.size !== rows.length ||
    rows.some((row, i) => row.target !== targets[i])
  )
    throw new Error("Require an exact, ordered selection of reviewed targets");
  return selected;
}

// Only accept a subsequence of the reviewed report, in the order shown.
// Capture by value so a caller cannot change the target after approval.
export function cacheSelection(
  input: unknown,
  targets: readonly string[],
  configPath: string,
  mode: ConfigMode = "standard",
  authorized?: () => boolean,
  worktreeFixtures?: WorktreeFixtures,
) {
  if (
    mode === "pilot" &&
    (targets.length !== 1 ||
      ![".next", ".next-local"].includes(basename(targets[0]!)))
  )
    throw new Error("The pilot requires one Next.js cache");
  const snapshot = structuredClone(input);
  const { data, policy, observedAt, engine, entries } =
    readReviewPlan(snapshot);
  const observed = Date.parse(observedAt);
  if (
    !configPath ||
    !engine ||
    !validObservationTime(observedAt) ||
    !historyFromPlan(data) ||
    policy.liveCodex !== true ||
    typeof policy.configFingerprint !== "string" ||
    !/^[a-f0-9]{64}$/.test(policy.configFingerprint) ||
    object(data.activity).available !== true ||
    !Number.isSafeInteger(object(data.disk).freeBytes) ||
    Number(object(data.disk).freeBytes) < 0
  )
    throw new Error("Require complete live scan evidence");
  const scope: CacheScope = {
    observed,
    configPath: resolve(configPath),
    mode,
    authorized,
    worktreeFixtures,
    engine,
    policy: policy.configFingerprint,
  };
  const rows = reviewedRows(entries as unknown as Entry[], targets, scope);
  return { scope, rows };
}
