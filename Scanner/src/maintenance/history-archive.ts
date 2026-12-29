import { lstatSync, readFileSync, readdirSync } from "node:fs";
import { basename, dirname, join } from "node:path";
import { object } from "./config.js";
import {
  historyFromPlan,
  replay,
  type DockerHistory,
  type HistorySource,
} from "./history.js";
import { dayMs } from "./model.js";

const dated = /^\d{4}-\d{2}-\d{2}\.json$/;
export const timezone = "America/Phoenix";
export const date = new Intl.DateTimeFormat("sv-SE", { timeZone: timezone });

function validReportEntry(input: unknown): boolean {
  const entry = object(input);
  return (
    [entry.resource, entry.action, entry.decision, entry.target].every(
      (field) => typeof field === "string",
    ) &&
    Array.isArray(entry.reasons) &&
    entry.reasons.every((reason) => typeof reason === "string") &&
    (entry.project == null || typeof entry.project === "string") &&
    (entry.estimatedBytes == null || Number.isSafeInteger(entry.estimatedBytes))
  );
}

export function completeHistory(
  plan: Record<string, unknown>,
  previous?: HistorySource,
) {
  if (
    plan.schemaVersion !== 2 ||
    !Array.isArray(plan.entries) ||
    !plan.entries.every(validReportEntry) ||
    !Array.isArray(plan.issues) ||
    plan.issues.length ||
    object(plan.activity).available !== true
  )
    return;
  const bytes = object(plan.disk).freeBytes;
  if (typeof bytes !== "number" || !Number.isSafeInteger(bytes) || bytes < 0)
    return;
  const current = historyFromPlan(plan);
  // Older plans can still describe caches, but cannot independently identify
  // each stopped container's image.
  if (
    !current ||
    current.objects.some((row) => row.kind === "container" && !row.image)
  )
    return;
  return previous ? replay(current, previous) : current;
}

function read(file: string): DockerHistory | undefined {
  if (!lstatSync(file).isFile()) return;
  const plan = object(JSON.parse(readFileSync(file, "utf8")));
  const result = completeHistory(plan);
  if (!result || !dated.test(basename(file))) return result;
  const day = basename(file, ".json");
  const observed = Date.parse(result.observedAt);
  const request =
    plan.monitoring === undefined ? undefined : object(plan.monitoring);
  if (request && (request.day !== day || request.timezone !== timezone)) return;
  // A queued scan can acquire the lock just after Phoenix midnight.
  if (
    day === date.format(observed) ||
    (request && day === date.format(observed - dayMs))
  )
    return result;
}

function priorFile(file: string) {
  const day = basename(file, ".json");
  const ms = Date.parse(day + "T12:00:00Z");
  return join(dirname(file), date.format(ms - dayMs) + ".json");
}

function* consecutive(file: string, first: DockerHistory) {
  yield first;
  if (!dated.test(basename(file))) return;
  for (;;) {
    file = priorFile(file);
    try {
      const older = read(file);
      if (!older) return;
      yield older;
    } catch {
      // A missing or unreadable day ends the proof, never skip to an older file.
      return;
    }
  }
}

export function previousHistory(file: string) {
  const current = read(file);
  return current && consecutive(file, current);
}

function latest(folder: string) {
  const name = readdirSync(folder)
    .filter((name) => dated.test(name))
    .sort()
    .at(-1);
  return name && join(folder, name);
}

export function manualHistory(previous?: string, now = Date.now()) {
  try {
    const folder = process.env.STORAGEBAR_SCAN_REPORT_DIRECTORY;
    const file = folder === undefined ? previous : latest(folder);
    if (!file) return;
    if (dated.test(basename(file))) {
      const day = basename(file, ".json");
      if (day !== date.format(now) && day !== date.format(now - dayMs)) return;
      if (
        !folder &&
        latest(dirname(file)) !== join(dirname(file), basename(file))
      )
        return;
    }
    return previousHistory(file);
  } catch {
    return undefined;
  }
}

// Review a saved observation against the archive as it existed at the scan.
// A detached plan with no dated evidence cannot qualify an image by itself.
export function reviewHistory(file: string, observedAt: string) {
  try {
    if (dated.test(basename(file))) return previousHistory(priorFile(file));
    return manualHistory(latest(dirname(file)), Date.parse(observedAt));
  } catch {
    return undefined;
  }
}
