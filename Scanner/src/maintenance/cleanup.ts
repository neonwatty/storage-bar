import { isDeepStrictEqual } from "node:util";
import { recheckAndRemove } from "./cache-recheck.js";
import {
  cacheSelection,
  type BatchTarget,
  type WorktreeFixtures,
  type CacheStatus,
  type CacheTarget,
  manifest,
} from "./cache-selection.js";
import { type ConfigMode } from "./config.js";
import type { Entry } from "./model.js";

export { manifest };

function sequence<T extends BatchTarget>(
  rows: T[],
  execute: (row: T) => CacheStatus,
) {
  let cursor = 0;
  let stopped = false;
  return {
    next(target: string) {
      const row = rows[cursor];
      if (!row || row.target !== target)
        throw new Error("Unexpected or already consumed cache target");
      cursor++;
      if (stopped)
        return {
          target,
          status: "held" as const,
          reason: "Prior outcome uncertain",
        };
      let status: CacheStatus;
      try {
        status = execute(row);
      } catch {
        status = "error";
      }
      stopped = status === "unverified" || status === "error";
      return stopped
        ? {
            target,
            status,
            reason:
              row.resource === "worktree"
                ? "Reconcile the checkout, branch and Git registration before retrying"
                : "Check target and private staging directory before retrying",
          }
        : { target, status };
    },
  };
}

// Internal handoff after the owner approves the selected targets. The caller
// journals approval before dispatch; this cursor can never retry an attempt.
export function prepareCacheBatch(
  input: unknown,
  targets: readonly string[],
  configPath: string,
  mode: ConfigMode = "standard",
  authorized?: () => boolean,
  worktreeFixtures?: WorktreeFixtures,
) {
  const { rows, scope } = cacheSelection(
    input,
    targets,
    configPath,
    mode,
    authorized,
    worktreeFixtures,
  );
  return sequence(rows, (row) => recheckAndRemove(scope, row));
}

interface Services {
  confirm: (rows: CacheTarget[]) => Promise<boolean>;
  rescan: (root: string) => Entry[];
  remove: (row: CacheTarget) => boolean;
}

// Keep injected simulations independent of any real filesystem adapter.
function simulatedBatch(rows: CacheTarget[], services: Services) {
  return sequence(rows, (row) => {
    const current = services.rescan(row.approval.root);
    const matches = current.filter((e) => e.target === row.target);
    if (matches.length !== 1 || !isDeepStrictEqual(matches[0], row))
      return "held";
    return services.remove(matches[0] as CacheTarget) ? "removed" : "held";
  });
}

// The legacy terminal command now goes through the app. This pure driver
// remains for injected lifecycle tests and cannot fall back to a real adapter.
export async function applyPlan(input: unknown, services: Services) {
  const selected = manifest(input, Date.now());
  const batch = simulatedBatch(selected, services);
  if (!(await services.confirm(selected))) throw new Error("Approval declined");
  return selected.map((row) => batch.next(row.target));
}
