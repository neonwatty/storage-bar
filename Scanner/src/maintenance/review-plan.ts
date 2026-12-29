import { object } from "./config.js";
import {
  imageEntry,
  shortHistory,
  validObservationTime,
  type HistorySource,
} from "./history.js";
import { completeHistory } from "./history-archive.js";
import type { ReviewTarget, Selection } from "./review.js";

type RecordFields = Record<string, unknown>;

export function imageSelections(
  data: RecordFields,
  observedAt: string,
  previous?: HistorySource,
) {
  if (data.dockerHistory === undefined) return { selected: [], held: {} };
  const current = completeHistory(data, previous);
  if (!current || current.observedAt !== observedAt)
    throw new Error("Invalid Docker history");
  // Replay may withdraw a candidate, never promote a hold. For example,
  // yesterday's archive cannot replace a missing same-day reference.
  const objects = object(data.dockerHistory).objects;
  if (!Array.isArray(objects) || !Array.isArray(data.entries))
    throw new Error("Invalid Docker history");
  const saved = new Map(objects.map(object).map((row) => [row.id, row]));
  const withheld = new Set(
    data.entries
      .map(object)
      .filter((row) => row.resource === "image" && row.decision !== "candidate")
      .map((row) => row.target),
  );
  const selected: Selection[] = [];
  const held = {
    referenced: 0,
    "Image evidence changed since scan": 0,
    [shortHistory]: 0,
  };
  for (const row of current.objects) {
    if (row.kind !== "image") continue;
    const prior = saved.get(row.id);
    if (
      row.review &&
      prior?.review === true &&
      !withheld.has(row.id) &&
      validObservationTime(prior.since) &&
      Date.parse(prior.since) === Date.parse(row.since) &&
      (prior.lastUsed == null ||
        (validObservationTime(prior.lastUsed) &&
          Date.parse(prior.lastUsed) < Date.parse(row.since)))
    ) {
      const entry = imageEntry(row);
      selected.push({
        bucket: "image",
        action: "review",
        target: entry.target,
        reason: entry.reasons[0]!,
        estimatedBytes: null,
      });
    } else if (row.state === "referenced") {
      held.referenced++;
    } else if (row.review) {
      held["Image evidence changed since scan"]++;
    } else {
      held[shortHistory]++;
    }
  }
  return { selected, held };
}

export function readReviewPlan(input: unknown) {
  const data = object(input);
  const observedAt = data.observedAt;
  if (
    data.mode !== "plan" ||
    data.schemaVersion !== 2 ||
    typeof observedAt !== "string" ||
    !Number.isFinite(Date.parse(observedAt)) ||
    !Array.isArray(data.entries) ||
    !Array.isArray(data.issues) ||
    data.issues.length
  )
    throw new Error("Require a complete version 2 storage plan");
  const policy =
    data.reviewPolicy === undefined ? {} : object(data.reviewPolicy);
  const history =
    data.dockerHistory === undefined ? {} : object(data.dockerHistory);
  const engine =
    typeof history.engineId === "string" ? history.engineId : undefined;
  return {
    data,
    observedAt,
    entries: data.entries.map(object),
    policy,
    engine,
  };
}

// Verification must account for every originally offered ID. Reconstructing
// review can withdraw a row, but cannot silently narrow a bucket-wide check.
export function requireImageScope(snapshot: unknown, selected: Selection[]) {
  const { data, entries } = readReviewPlan(snapshot);
  const rows = object(data.dockerHistory).objects;
  if (!Array.isArray(rows)) throw new Error("Invalid Docker history");
  const expected = new Set([
    ...rows
      .map(object)
      .filter((row) => row.kind === "image" && row.review === true)
      .map((row) => row.id),
    ...entries
      .filter((row) => row.resource === "image" && row.decision === "candidate")
      .map((row) => row.target),
  ]);
  for (const row of selected) {
    if (!expected.delete(row.target))
      throw new Error("Image verification scope changed");
  }
  if (expected.size) throw new Error("Image verification scope changed");
}

export function includeCheckoutProof(
  candidates: Selection[],
  selected: ReviewTarget[],
) {
  for (const row of selected) {
    const source = candidates.find((item) => item.target === row.target);
    const proof = object(object(source?.checkpoint).worktreeIdentity);
    const { branch } = proof;
    if (branch !== undefined && typeof branch !== "string")
      throw new Error("Invalid worktree branch");
    row.checkout = {
      head: String(proof.head),
      rootId: String(proof.rootId),
      ...(branch !== undefined ? { branch } : {}),
    };
  }
}

export function countHolds(input: RecordFields[]) {
  const counts = new Map<string, number>();
  for (const row of input)
    if (row.decision === "hold" && Array.isArray(row.reasons))
      for (const reason of row.reasons)
        if (typeof reason === "string")
          counts.set(reason, (counts.get(reason) ?? 0) + 1);
  return Object.fromEntries([...counts].sort(([a], [b]) => a.localeCompare(b)));
}
