import { lstatSync, readFileSync, readdirSync } from "node:fs";
import { basename, dirname, join, resolve } from "node:path";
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

function sameContainers(entries: unknown[], history: DockerHistory) {
  const ids = new Set(
    history.objects.filter((r) => r.kind === "container").map((r) => r.id),
  );
  for (const input of entries) {
    const row = object(input);
    if (row.resource !== "container") continue;
    const id =
      typeof row.target === "string" &&
      (ids.has(row.target)
        ? row.target
        : / \(([a-f0-9]{64})\)$/.exec(row.target)?.[1]);
    if (!id || !ids.delete(id)) return false;
  }
  const referenced = new Set(
    history.objects
      .filter((row) => row.kind === "container")
      .map((row) => row.image),
  );
  return (
    ids.size === 0 &&
    history.objects.every(
      (row) =>
        row.kind !== "image" ||
        (row.state === "referenced") === referenced.has(row.id),
    )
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
    !sameContainers(plan.entries, current) ||
    current.objects.some((row) => row.kind === "container" && !row.image)
  )
    return;
  return previous ? replay(current, previous) : current;
}

function read(file: string): DockerHistory | undefined {
  if (!lstatSync(file).isFile()) throw new Error("Expected a regular report");
  const plan = object(JSON.parse(readFileSync(file, "utf8")));
  const result = completeHistory(plan);
  return result && validDay(file, plan, result.observedAt) ? result : undefined;
}

function validDay(
  file: string,
  plan: Record<string, unknown>,
  observedAt: string,
) {
  if (!dated.test(basename(file))) return true;
  const day = basename(file, ".json");
  const observed = Date.parse(observedAt);
  const request =
    plan.monitoring === undefined ? undefined : object(plan.monitoring);
  if (request && (request.day !== day || request.timezone !== timezone))
    return false;
  // A queued scan can acquire the lock just after Phoenix midnight.
  return (
    day === date.format(observed) ||
    (!!request && day === date.format(observed - dayMs))
  );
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

export function manualHistory(previous: string | undefined, now: number) {
  const folder = process.env.STORAGEBAR_SCAN_REPORT_DIRECTORY;
  try {
    const file = folder === undefined ? previous : latest(folder);
    if (!file) return;
    const prior = previousHistory(file);
    if (dated.test(basename(file))) {
      const day = basename(file, ".json");
      if (day !== date.format(now) && day !== date.format(now - dayMs)) return;
      if (
        !folder &&
        latest(dirname(file)) !== join(dirname(file), basename(file))
      )
        return;
    }
    return prior;
  } catch (error) {
    if (folder === undefined) throw error;
    return undefined;
  }
}

// Review a saved observation against the archive as it existed at the scan.
// A detached plan with no dated evidence cannot qualify an image by itself.
export function reviewHistory(
  file: string,
  observedAt: string,
  plan: Record<string, unknown>,
  now: number,
) {
  const folder = process.env.STORAGEBAR_SCAN_REPORT_DIRECTORY ?? dirname(file);
  const archived =
    dated.test(basename(file)) &&
    (plan.monitoring !== undefined ||
      resolve(dirname(file)) === resolve(folder));
  if (
    !lstatSync(file).isFile() ||
    (archived && !validDay(file, plan, observedAt))
  )
    throw new Error("Invalid observation date or file");
  try {
    if (archived) return previousHistory(priorFile(file));
    const when = Date.parse(observedAt);
    const today = join(folder, date.format(when) + ".json");
    // Only an independently validated later publication may be skipped. A
    // malformed current-day file must never bridge a missing observation.
    try {
      const sameDay = read(today);
      if (!sameDay || Date.parse(sameDay.observedAt) > now) return;
      if (Date.parse(sameDay.observedAt) === when) return;
      if (Date.parse(sameDay.observedAt) < when)
        return consecutive(today, sameDay);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ENOENT") return;
    }
    return previousHistory(priorFile(today));
  } catch {
    return undefined;
  }
}
