import { readFileSync } from "node:fs";
import { basename, isAbsolute, normalize, resolve } from "node:path";
import { isDeepStrictEqual } from "node:util";
import { object } from "./config.js";
import { dayMs } from "./model.js";
import { beneath } from "./system.js";
import { imageSelections, readReviewPlan } from "./review-plan.js";

const buckets = ["cache", "worktree", "container", "image"] as const;
export type Bucket = (typeof buckets)[number];
type RecordFields = Record<string, unknown>;

export interface Selection {
  bucket: Bucket;
  target: string;
  action: "remove" | "stop";
  reason: string;
  estimatedBytes: number | null;
  project?: string;
  projectId?: string;
  checkpoint?: unknown;
}

export interface ReviewTarget extends Omit<Selection, "checkpoint"> {
  argv?: string[];
  checkout?: { rootId: string; head: string; branch?: string };
}

function countHolds(input: RecordFields[]) {
  const counts = new Map<string, number>();
  for (const row of input)
    if (row.decision === "hold" && Array.isArray(row.reasons))
      for (const reason of row.reasons)
        if (typeof reason === "string")
          counts.set(reason, (counts.get(reason) ?? 0) + 1);
  return Object.fromEntries([...counts].sort(([a], [b]) => a.localeCompare(b)));
}

function path(input: unknown): input is string {
  return (
    typeof input === "string" &&
    isAbsolute(input) &&
    input !== "/" &&
    normalize(input) === input &&
    !input.includes("\0")
  );
}

function gitSelection(row: RecordFields, bucket: Bucket): Selection {
  const { target, project } = row;
  if (!path(target) || !path(project) || project === target)
    throw new Error("Invalid Git cleanup candidate");
  let projectId: string | undefined;
  if (bucket === "cache") {
    const approval = object(row.approval);
    if (
      !path(approval.root) ||
      approval.root === target ||
      !beneath(target, approval.root) ||
      ![".next", ".next-local", "node_modules"].includes(basename(target))
    )
      throw new Error("Invalid generated-output candidate");
  } else {
    const proof = object(row.worktreeIdentity);
    if (
      typeof proof.head !== "string" ||
      typeof proof.rootId !== "string" ||
      typeof proof.projectId !== "string" ||
      typeof proof.fingerprint !== "string"
    )
      throw new Error("Worktree review requires a plan with checkout identity");
    projectId = proof.projectId;
  }
  return {
    bucket,
    target,
    project,
    ...(projectId ? { projectId } : {}),
    action: "remove",
    reason: reason(row),
    estimatedBytes: estimate(row.estimatedBytes),
    checkpoint: row,
  };
}

function reason(row: RecordFields): string {
  return Array.isArray(row.reasons) &&
    row.reasons.every((value) => typeof value === "string")
    ? row.reasons.join(", ")
    : "";
}

function estimate(value: unknown): number | null {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0
    ? value
    : null;
}

function containerSelection(row: RecordFields): Selection {
  const id =
    typeof row.target === "string" &&
    / \(([a-f0-9]{64})\)$/.exec(row.target)?.[1];
  if (!id || (row.action !== "remove" && row.action !== "stop"))
    throw new Error("Invalid Docker container candidate");
  return {
    bucket: "container",
    target: id,
    action: row.action,
    reason: reason(row),
    estimatedBytes: estimate(row.estimatedBytes),
    checkpoint: row,
  };
}

function selections(input: unknown, bucket: Bucket) {
  const { data, observedAt, entries, policy, engine } = readReviewPlan(input);
  if (bucket === "image")
    return { observedAt, policy, engine, ...imageSelections(data, observedAt) };
  const resource = bucket === "cache" ? "generated-output" : bucket;
  const rows = entries.filter((row) => row.resource === resource);
  const selected = rows
    .filter((row) => row.decision === "candidate")
    .map((row) =>
      bucket === "container"
        ? containerSelection(row)
        : gitSelection(row, bucket),
    );
  return { observedAt, selected, held: countHolds(rows), policy, engine };
}

function argv(row: Selection): string[] | undefined {
  switch (row.bucket) {
    case "cache":
      return;
    case "worktree":
      return [
        "git",
        "-C",
        row.project!,
        "worktree",
        "remove",
        "--",
        row.target,
      ];
    case "container":
      return [
        "docker",
        "--context",
        "orbstack",
        "container",
        row.action === "stop" ? "stop" : "rm",
        row.target,
      ];
    case "image":
      return ["docker", "--context", "orbstack", "image", "rm", row.target];
  }
}

type Selected = ReturnType<typeof selections>;

function fromFile(file: string, bucket: Bucket) {
  return selections(readSnapshot(file), bucket);
}

export function readSnapshot(file: string): unknown {
  return JSON.parse(readFileSync(file, "utf8")) as unknown;
}

function reviewTargets(input: Selected, target?: string): ReviewTarget[] {
  const selected = input.selected.filter(
    (row) => !target || row.target === target,
  );
  if (new Set(selected.map((row) => row.target)).size !== selected.length)
    throw new Error("Duplicate cleanup target");
  if (target && !selected.length)
    throw new Error("Target is not in the reviewed candidates");
  return selected.map((row) => {
    return {
      bucket: row.bucket,
      target: row.target,
      action: row.action,
      reason: row.reason,
      estimatedBytes: row.estimatedBytes,
      ...(row.project ? { project: row.project } : {}),
      ...(row.projectId ? { projectId: row.projectId } : {}),
    };
  });
}

function requireRecent(observedAt: string, now: number) {
  const age = now - Date.parse(observedAt);
  if (age < 0 || age > dayMs)
    throw new Error("Review requires a plan from the last 24 hours");
}

export function review(file: string, bucket: Bucket, now: number) {
  const input = fromFile(file, bucket);
  requireRecent(input.observedAt, now);
  const targets = reviewTargets(input);
  return {
    observedAt: input.observedAt,
    bucket,
    targets,
    ...(bucket === "cache" && targets.length
      ? {
          batchArgv: [
            "storage-maintenance",
            "apply",
            "--report",
            resolve(file),
          ],
        }
      : {}),
    holds: input.held,
  };
}

export function recheck(
  original: unknown,
  fresh: unknown,
  bucket: Bucket,
  target: string,
  now: number,
) {
  if (bucket === "cache")
    throw new Error("The cache apply command performs its own recheck");
  const earlier = selections(original, bucket);
  requireRecent(earlier.observedAt, now);
  const expected = reviewTargets(earlier, target)[0]!;
  const current = selections(fresh, bucket);
  const age = now - Date.parse(current.observedAt);
  if (
    Date.parse(current.observedAt) <= Date.parse(earlier.observedAt) ||
    age < 0 ||
    age > 60_000
  )
    throw new Error(
      "Recheck requires a newer plan observed less than one minute ago",
    );
  if (
    !earlier.engine ||
    current.engine !== earlier.engine ||
    typeof earlier.policy.configFingerprint !== "string" ||
    earlier.policy.configFingerprint !== current.policy.configFingerprint ||
    (bucket === "worktree" &&
      (earlier.policy.liveCodex !== true || current.policy.liveCodex !== true))
  )
    throw new Error(
      "Recheck requires the same configuration and local Docker engine, with live Codex activity for worktrees",
    );
  const reviewed = reviewTargets(current, target)[0]!;
  if (
    expected.action !== reviewed.action ||
    !isDeepStrictEqual(
      earlier.selected.find((row) => row.target === target)?.checkpoint,
      current.selected.find((row) => row.target === target)?.checkpoint,
    )
  )
    throw new Error("Candidate changed during recheck");
  const selected = current.selected.find((row) => row.target === target)!;
  return { ...reviewed, argv: argv(selected) };
}

export function verificationScope(
  snapshot: unknown,
  bucket: Bucket,
  target?: string,
): { targets: ReviewTarget[]; engine: string | undefined } {
  const report = selections(snapshot, bucket);
  const selected = reviewTargets(report, target);
  if (!selected.length) throw new Error("No targets to verify");
  if (bucket === "worktree") {
    for (const row of selected) {
      const source = report.selected.find((item) => item.target === row.target);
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
  return { targets: selected, engine: report.engine };
}

export function parseBucket(value: string | undefined): Bucket {
  if (value && buckets.some((bucket) => bucket === value))
    return value as Bucket;
  throw new Error("Choose a bucket: cache, worktree, container, or image");
}
