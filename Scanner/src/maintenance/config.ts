import { readFileSync } from "node:fs";
import { homedir } from "node:os";
import { isAbsolute, join, normalize } from "node:path";

export interface Repository {
  path: string;
  worktreeRoots: string[];
  publishedRef: string | null;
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
  return [...new Set(value.map(absolute))];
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
  keys(input, ["path", "worktreeRoots", "publishedRef"]);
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
  };
}

export type ConfigMode = "standard" | "pilot" | "batches";

export function loadConfig(
  path: string,
  mode: ConfigMode = "standard",
): Config {
  const input = object(JSON.parse(readFileSync(path, "utf8")));
  keys(input, [
    "repositories",
    "protectedPaths",
    "codexWorktreeRoots",
    "diskPath",
    "activityFile",
    "orbStack",
    "generatedDays",
    "worktreeDays",
    "stoppedDays",
    "warnFreeGB",
    "criticalFreeGB",
  ]);
  if (!Array.isArray(input.repositories)) {
    throw new Error("repositories must be an explicit array");
  }
  if (input.orbStack !== undefined && typeof input.orbStack !== "boolean") {
    throw new Error("orbStack must be a boolean");
  }
  const generatedDays = number(input.generatedDays, 7, "generatedDays");
  // Match the machine launchers on every read, including the last recheck.
  // Keep the original file as the source for all other policy values.
  const worktreeDays =
    mode === "standard" ? number(input.worktreeDays, 30, "worktreeDays") : 7;
  const warnFreeGB = number(input.warnFreeGB, 500, "warnFreeGB");
  const criticalFreeGB = number(input.criticalFreeGB, 250, "criticalFreeGB");
  if (
    generatedDays < 7 ||
    worktreeDays < generatedDays ||
    criticalFreeGB >= warnFreeGB
  ) {
    throw new Error("Activity and free-space thresholds must be ordered");
  }
  const home = homedir();
  return {
    repositories: input.repositories.map(repo),
    protectedPaths: [
      join(home, ".codex/worktree-recovery"),
      join(home, "Library/Developer/CoreSimulator"),
      join(home, ".android/avd"),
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
    generatedDays,
    worktreeDays,
    stoppedDays: number(input.stoppedDays, 7, "stoppedDays"),
    warnFreeGB,
    criticalFreeGB,
  };
}
