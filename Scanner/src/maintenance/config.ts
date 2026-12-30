import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { homedir } from "node:os";
import { isAbsolute, join, normalize } from "node:path";
import { automatedFloor, dayMs } from "./model.js";

export interface Repository {
  path: string;
  worktreeRoots: string[];
  publishedRef: string | null;
  worktreeMode?: "all" | "folders" | "selected";
  selectedWorktrees?: string[];
  excludedWorktrees?: string[];
}

export interface Config {
  repositories: Repository[];
  protectedPaths: string[];
  codexWorktreeRoots: string[];
  diskPath: string;
  activityFile: string | null;
  orbStack: boolean;
  generatedDays: number;
  worktreeDays: number;
  stoppedDays: number;
  warnFreeGB: number;
  criticalFreeGB: number;
  policyRevision?: string;
}

export const defaultConfigPath = join(
  homedir(),
  ".config/engineering-managers/maintenance.json",
);

export function object(value: unknown): Record<string, unknown> {
  if (value === null || typeof value !== "object" || Array.isArray(value)) {
    throw new Error("Expected a JSON object");
  }
  return value as Record<string, unknown>;
}

function keys(value: Record<string, unknown>, allowed: string[]): void {
  const unknown = Object.keys(value).filter((key) => !allowed.includes(key));
  if (unknown.length) throw new Error("Unknown configuration key");
}

function absolute(value: unknown): string {
  if (typeof value !== "string" || !isAbsolute(value) || value.includes("\0")) {
    throw new Error("Maintenance paths must be absolute");
  }
  return normalize(value).replace(/\/$/, "") || "/";
}

function paths(value: unknown): string[] {
  if (!Array.isArray(value)) throw new Error("Expected an array of paths");
  return [...new Set(Array.from(value, absolute))];
}

function number(value: unknown, fallback: number, label: string): number {
  if (value === undefined) return fallback;
  if (typeof value !== "number" || !Number.isSafeInteger(value) || value <= 0) {
    throw new Error(`${label} must be a positive integer`);
  }
  return value;
}

function repo(value: unknown): Repository {
  const input = object(value);
  keys(input, [
    "path",
    "worktreeRoots",
    "publishedRef",
    "worktreeMode",
    "selectedWorktrees",
    "excludedWorktrees",
  ]);
  const { worktreeMode, selectedWorktrees, excludedWorktrees } = input;
  if (
    worktreeMode !== undefined &&
    worktreeMode !== "all" &&
    worktreeMode !== "folders" &&
    worktreeMode !== "selected"
  ) {
    throw new Error("Invalid worktree mode");
  }
  const path = absolute(input.path);
  const publishedRef = input.publishedRef ?? null;
  if (
    publishedRef !== null &&
    (typeof publishedRef !== "string" ||
      !/^refs\/remotes\/[A-Za-z0-9._/-]+$/.test(publishedRef) ||
      publishedRef.includes("..") ||
      publishedRef.endsWith("/HEAD"))
  ) {
    throw new Error("publishedRef must name an explicit remote-tracking ref");
  }
  return {
    path,
    worktreeRoots:
      input.worktreeRoots === undefined ? [path] : paths(input.worktreeRoots),
    publishedRef,
    // Keep legacy fingerprints stable. Only saved rules enter the fingerprint,
    // never the changing set of Git registrations discovered during a scan.
    ...(worktreeMode === undefined ? {} : { worktreeMode }),
    ...(selectedWorktrees === undefined
      ? {}
      : { selectedWorktrees: paths(selectedWorktrees) }),
    ...(excludedWorktrees === undefined
      ? {}
      : { excludedWorktrees: paths(excludedWorktrees) }),
  };
}

export type ConfigMode = "standard" | "pilot" | "batches";

export function loadConfig(
  path: string,
  mode: ConfigMode = "standard",
): Config {
  return resolveConfig(JSON.parse(readFileSync(path, "utf8")), mode);
}

export function configFingerprint(config: Config): string {
  return createHash("sha256").update(JSON.stringify(config)).digest("hex");
}

export function builtInProtections() {
  const home = homedir();
  return [
    join(home, ".codex/worktree-recovery"),
    join(home, "Library/Developer/CoreSimulator"),
    join(home, ".android/avd"),
  ];
}

export const editableKeys = [
  "generatedDays",
  "worktreeDays",
  "stoppedDays",
  "protectedPaths",
] as const;

function revision(input: Record<string, unknown>) {
  if (!Object.hasOwn(input, "policyRevision")) return;
  const id = input.policyRevision;
  if (
    typeof id !== "string" ||
    !/^v1:[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(
      id,
    ) ||
    !editableKeys.every(
      (key) => Object.hasOwn(input, key) && input[key] != null,
    )
  )
    throw new Error("Invalid saved policy");
  return id;
}

function thresholds(input: Record<string, unknown>, mode: ConfigMode) {
  const policyRevision = revision(input);
  const generatedDays = number(
    input.generatedDays,
    automatedFloor,
    "generatedDays",
  );
  // Legacy machine launchers already adjust their scan input. The worker
  // reads the raw file. A saved v1 policy always carries the effective value.
  const worktreeDays =
    mode === "standard" || policyRevision
      ? number(input.worktreeDays, 30, "worktreeDays")
      : 7;
  const stoppedDays = number(input.stoppedDays, 7, "stoppedDays");
  if (
    policyRevision &&
    ![generatedDays, worktreeDays, stoppedDays].every((days) =>
      Number.isSafeInteger(days * dayMs),
    )
  )
    throw new Error("Invalid idle duration");
  const warnFreeGB = number(input.warnFreeGB, 500, "warnFreeGB");
  const criticalFreeGB = number(input.criticalFreeGB, 250, "criticalFreeGB");
  if (
    generatedDays < automatedFloor ||
    worktreeDays < generatedDays ||
    criticalFreeGB >= warnFreeGB
  ) {
    throw new Error("Activity and free-space thresholds must be ordered");
  }
  return {
    generatedDays,
    worktreeDays,
    stoppedDays,
    warnFreeGB,
    criticalFreeGB,
    ...(policyRevision ? { policyRevision } : {}),
  };
}

export function resolveConfig(
  value: unknown,
  mode: ConfigMode = "standard",
): Config {
  if (!["standard", "pilot", "batches"].includes(mode))
    throw new Error("Unknown policy mode");
  const input = object(value);
  keys(input, [
    "repositories",
    "policyRevision",
    ...editableKeys,
    "codexWorktreeRoots",
    "diskPath",
    "activityFile",
    "orbStack",
    "warnFreeGB",
    "criticalFreeGB",
  ]);
  if (!Array.isArray(input.repositories)) {
    throw new Error("repositories must be an explicit array");
  }
  if (input.orbStack !== undefined && typeof input.orbStack !== "boolean") {
    throw new Error("orbStack must be a boolean");
  }
  const repositories = input.repositories.map(repo);
  if (
    new Set(repositories.map((item) => item.path)).size !== repositories.length
  )
    throw new Error("Duplicate repository");
  const home = homedir();
  return {
    repositories,
    protectedPaths: [
      ...builtInProtections(),
      ...paths(input.protectedPaths ?? []),
    ],
    codexWorktreeRoots: [
      join(home, ".codex/worktrees"),
      ...paths(input.codexWorktreeRoots ?? []),
    ],
    diskPath: absolute(input.diskPath ?? home),
    activityFile:
      input.activityFile === undefined ? null : absolute(input.activityFile),
    orbStack: input.orbStack ?? true,
    ...thresholds(input, mode),
  };
}
