import { basename, isAbsolute, resolve } from "node:path";
import { type ConfigMode, object } from "./config.js";
import { historyFromPlan, validObservationTime } from "./history.js";
import { dayMs, type Entry } from "./model.js";
import { readReviewPlan } from "./review-plan.js";
import { beneath } from "./system.js";

export type CacheTarget = Entry & {
  approval: NonNullable<Entry["approval"]>;
};
export type CacheStatus =
  "removed" | "held" | "alreadyRemoved" | "unverified" | "error";

export interface CacheScope {
  observed: number;
  configPath: string;
  mode: ConfigMode;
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

export function manifest(input: unknown, now: number): CacheTarget[] {
  const { entries, observedAt } = readReviewPlan(input);
  const age = now - Date.parse(observedAt);
  if (age < 0 || age > dayMs)
    throw new Error("Require a complete plan from the last 24 hours");
  const selected = (entries as unknown as Entry[]).filter(available);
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

// Only accept a subsequence of the reviewed report, in the order shown.
// Capture by value so a caller cannot change the target after approval.
export function cacheSelection(
  input: unknown,
  targets: readonly string[],
  configPath: string,
  mode: ConfigMode = "standard",
  authorized?: () => boolean,
) {
  if (
    (mode === "pilot" && targets.length !== 1) ||
    (mode !== "standard" &&
      targets.some(
        (target) => ![".next", ".next-local"].includes(basename(target)),
      ))
  )
    throw new Error(
      mode === "pilot"
        ? "The pilot requires one Next.js cache"
        : "Only Next.js caches are enabled",
    );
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
    engine,
    policy: policy.configFingerprint,
  };
  const requested = new Set(targets);
  const rows = manifest(snapshot, Date.now()).filter((row) =>
    requested.has(row.target),
  );
  if (
    !rows.length ||
    targets.length !== rows.length ||
    rows.some((row, i) => row.target !== targets[i]) ||
    entries.filter((entry) => requested.has(String(entry.target))).length !==
      rows.length ||
    new Set(rows.map((row) => row.approval.targetId)).size !== rows.length
  )
    throw new Error("Require an exact, ordered selection of reviewed caches");
  for (const row of rows) validateProof(row, observed);
  return { scope, rows };
}
