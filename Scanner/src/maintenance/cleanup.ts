import { randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import { createInterface } from "node:readline/promises";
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
import { type ConfigMode, defaultConfigPath } from "./config.js";
import type { Entry } from "./model.js";

export { manifest };

async function confirm(selected: CacheTarget[]) {
  const { stdin, stderr } = process;
  if (!stdin.isTTY || !stderr.isTTY)
    throw new Error("Owner approval requires an interactive terminal");
  const rl = createInterface({ input: stdin, output: stderr });
  try {
    for (const item of selected)
      stderr.write(JSON.stringify(item.target) + "\n");
    const code =
      "REMOVE " + selected.length + " " + randomBytes(4).toString("hex");
    const reply = await rl.question(
      "Permanently delete only unchanged generated directories above? Type " +
        code +
        " to approve: ",
    );
    return reply === code;
  } finally {
    rl.close();
  }
}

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

export async function applyPlan(
  input: unknown,
  services?: Services,
  configPath = defaultConfigPath,
  target?: string,
) {
  const selected = manifest(input, Date.now()).filter(
    (row) => target === undefined || row.target === target,
  );
  if (!selected.length) throw new Error("Target is not a reviewed cache");
  const targets = selected.map((row) => row.target);
  const batch = services
    ? simulatedBatch(selected, services)
    : prepareCacheBatch(input, targets, configPath);
  if (!(await (services?.confirm ?? confirm)(selected)))
    throw new Error("Approval declined");
  return targets.map((path) => batch.next(path));
}

export async function cleanup(
  file: string,
  configPath = defaultConfigPath,
  target?: string,
) {
  const input: unknown = JSON.parse(readFileSync(file, "utf8"));
  const results = await applyPlan(input, undefined, configPath, target);
  console.log(JSON.stringify({ mode: "apply", results }));
  return results.some((r) => r.status !== "removed") ? 2 : 0;
}
