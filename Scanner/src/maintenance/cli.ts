#!/usr/bin/env node
import { parseArgs } from "node:util";
import { defaultConfigPath, loadConfig } from "./config.js";
import { report } from "./report.js";
import { command } from "./system.js";
import { manualHistory } from "./history-archive.js";
import type { Entry } from "./model.js";
import {
  parseBucket,
  readSnapshot,
  recheck,
  review,
  verificationScope,
} from "./review.js";
import { verify } from "./verify.js";
import { runScan } from "./scan-run.js";
import { snapshotCommand } from "./status.js";
const help = [
  "Usage: storage-maintenance plan [--config <file>] [--json] [--previous <report>]",
  "       storage-maintenance status [--snapshot <file>]",
  "       storage-maintenance propose --observation <uuid> --target <path-or-id> [--target ...] [--snapshot <file>]",
  "       storage-maintenance request --snapshot <fixture-status> --observation <uuid> --target <path-or-id> [--target ...]",
  "       storage-maintenance receipt --id <uuid> [--snapshot <file>]",
  "       storage-maintenance apply --report <app-status-or-plan> [--snapshot <fixture-status>] [--target <cache-path>] [--config <file>]",
  "       storage-maintenance review --report <file> --bucket <cache|worktree|container|image>",
  "       storage-maintenance recheck --report <file> --bucket <worktree|container> --target <id-or-path> [--config <file>]",
  "       storage-maintenance verify --report <file> --bucket <cache|worktree|container|image> [--target <id-or-path>] [--config <file>]",
].join("\n");
function bytes(size: number): string {
  return `${(size / 1e9).toFixed(2)} GB`;
}

function describe(entry: Entry): string {
  const prefix =
    entry.decision === "candidate" ? `Would ${entry.action}` : "Hold";
  const note = entry.reasons.length ? ` — ${entry.reasons.join(", ")}` : "";
  const size =
    entry.estimatedBytes === null ? "" : ` (${bytes(entry.estimatedBytes)})`;
  const activity = entry.lastActivityAt
    ? ` [last activity ${entry.lastActivityAt}]`
    : "";
  return `${prefix} [${entry.resource}] ${JSON.stringify(entry.target)}${size}${activity}${note}`;
}

function print(result: ReturnType<typeof report>): void {
  console.log("Read-only storage maintenance plan");
  if (result.disk) {
    console.log(
      `Disk ${result.disk.level}: ${bytes(result.disk.freeBytes)} free`,
    );
  }
  for (const entry of result.entries) console.log(describe(entry));
  for (const row of result.orbStackUsage) {
    console.log(
      `OrbStack ${row.type}: ${row.size} used, ${row.reclaimable} reclaimable`,
    );
  }
  for (const issue of result.issues) console.log(`Unavailable: ${issue}`);
  const count = result.entries.filter(
    (entry) => entry.decision === "candidate",
  ).length;
  console.log(
    `${count} proposed actions, ${result.entries.length - count} held`,
  );
}

function scanArguments(args: string[]) {
  return parseArgs({
    args,
    allowPositionals: true,
    tokens: true,
    options: {
      config: { type: "string" },
      report: { type: "string" },
      snapshot: { type: "string" },
      previous: { type: "string" },
      bucket: { type: "string" },
      target: { type: "string" },
      json: { type: "boolean" },
      help: { type: "boolean", short: "h" },
    },
  });
}

async function main(args: string[]): Promise<number> {
  if (
    args[0] === "status" ||
    args[0] === "receipt" ||
    args[0] === "propose" ||
    args[0] === "request"
  ) {
    return snapshotCommand(args[0], args.slice(1));
  }
  const parsed = scanArguments(args);
  if (parsed.values.help) {
    console.log(help);
    return 0;
  }
  const operation = parsed.positionals[0];
  if (operation === "apply") {
    const { report, snapshot, target, config } = parsed.values;
    const options = parsed.tokens.filter((token) => token.kind === "option");
    if (
      parsed.positionals.length !== 1 ||
      !report?.trim() ||
      !Object.entries(parsed.values).every(
        ([name, value]) =>
          ["config", "report", "target", "snapshot"].includes(name) &&
          typeof value === "string" &&
          value.trim(),
      ) ||
      new Set(options.map((token) => token.name)).size !== options.length
    )
      throw new Error(help);
    const { legacyApply } = await import("./apply-request.js");
    return legacyApply(report, snapshot, config, target);
  }
  if (parsed.values.snapshot !== undefined) throw new Error(help);
  if (
    parsed.positionals.length === 1 &&
    ["review", "recheck", "verify"].includes(operation ?? "")
  ) {
    return inspectOperation(operation!, parsed.values);
  }
  if (
    parsed.values.report !== undefined ||
    parsed.values.bucket !== undefined ||
    parsed.values.target !== undefined ||
    parsed.positionals.length !== 1 ||
    parsed.positionals[0] !== "plan"
  ) {
    throw new Error(help);
  }
  return plan(parsed.values);
}

function plan(values: { config?: string; previous?: string; json?: boolean }) {
  return runScan("manual", (inventory) => {
    const config = loadConfig(values.config ?? defaultConfigPath);
    const observed = Date.now();
    const previous = manualHistory(values.previous, observed);
    const result = report(config, inventory, observed, previous);
    if (values.json) console.log(JSON.stringify(result, null, 2));
    else print(result);
    return result.issues.length
      ? { status: 2, outcome: "incomplete" }
      : { status: 0, outcome: "complete" };
  });
}

function inspectOperation(
  operation: string,
  values: {
    report?: string;
    bucket?: string;
    target?: string;
    config?: string;
    json?: boolean;
    previous?: string;
  },
) {
  const file = values.report;
  if (!file || values.json || values.previous) throw new Error(help);
  const bucket = parseBucket(values.bucket);
  if (operation === "review") {
    if (values.target || values.config) throw new Error(help);
    console.log(JSON.stringify(review(file, bucket, Date.now())));
    return 0;
  }
  if (operation === "recheck" && bucket === "image")
    throw new Error("Images are review-only");
  const config = loadConfig(values.config ?? defaultConfigPath);
  const now = Date.now();
  const snapshot = readSnapshot(file);
  if (operation === "verify") {
    const { targets, engine } = verificationScope(
      snapshot,
      bucket,
      values.target,
      file,
    );
    const outcome = verify(targets, config, command, now, engine);
    console.log(JSON.stringify(outcome));
    return outcome.results.every((row) => row.status === "verified") ? 0 : 2;
  }
  if (bucket === "cache" || !values.target) throw new Error(help);
  verificationScope(snapshot, bucket, values.target);
  const only =
    bucket === "worktree" ? new Set([values.target]) : new Set<string>();
  const current = report(config, command, now, undefined, only);
  console.log(
    JSON.stringify(
      recheck(snapshot, current, bucket, values.target, Date.now()),
    ),
  );
  return 0;
}

try {
  process.exitCode = await main(process.argv.slice(2));
} catch (error) {
  console.error(
    error instanceof Error ? error.message : "Unable to produce plan",
  );
  process.exitCode = 1;
}
