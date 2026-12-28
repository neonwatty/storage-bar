import { readFileSync } from "node:fs";
import { isAbsolute } from "node:path";
import { object } from "./config.js";
import { beneath } from "./system.js";

export interface Activity {
  path: string;
  lastActivity: number | null;
  protected: boolean;
  automated?: boolean;
}

function timestamp(value: unknown, now: number): number {
  const time = typeof value === "string" ? Date.parse(value) : NaN;
  if (!Number.isFinite(time) || time > now)
    throw new Error("Invalid activity time");
  return time;
}

function activity(value: unknown, now: number): Activity {
  const row = object(value);
  if (
    typeof row.path !== "string" ||
    !isAbsolute(row.path) ||
    typeof row.active !== "boolean" ||
    typeof row.pinned !== "boolean"
  ) {
    throw new Error("Invalid worktree activity row");
  }
  return {
    path: row.path,
    protected: row.active || row.pinned,
    lastActivity:
      row.lastActivityAt == null ? null : timestamp(row.lastActivityAt, now),
  };
}

export function readActivity(
  file: string | null,
  now: number,
): Activity[] | null {
  if (!file) return null;
  try {
    const snapshot = object(JSON.parse(readFileSync(file, "utf8")));
    if (
      now - timestamp(snapshot.observedAt, now) > 60 * 60 * 1000 ||
      !Array.isArray(snapshot.worktrees)
    ) {
      return null;
    }
    return snapshot.worktrees.map((row) => activity(row, now));
  } catch {
    return null;
  }
}

export type ActivityInventory = Activity[] & { activeSchedules?: string };
export function activityForTree(rows: ActivityInventory | null, root: string) {
  const matching = (rows ?? []).filter((row) => beneath(row.path, root));
  return {
    automated:
      matching.length > 0 && matching.every((row) => row.automated === true),
    protected:
      !!rows?.activeSchedules?.includes(root) ||
      matching.some((row) => row.protected || row.lastActivity === null),
    lastActivity:
      matching.reduce(
        (latest, row) => Math.max(latest, row.lastActivity ?? 0),
        0,
      ) || null,
  };
}
