import { type Command } from "./system.js";
import { dayMs } from "./model.js";
import { object } from "./config.js";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

interface Sample {
  id: string;
  kind: "container" | "image";
  state: string;
  firstSeen: string;
  since: string;
  lastUsed: string | null;
  review: boolean;
}
export interface DockerHistory {
  observedAt: string;
  objects: Sample[];
  engineId?: string;
}
export function previousHistory(file: string): DockerHistory | undefined {
  return historyFromPlan(JSON.parse(readFileSync(file, "utf8")));
}

export function manualHistory(previous?: string): DockerHistory | undefined {
  const folder = process.env.STORAGEBAR_SCAN_REPORT_DIRECTORY;
  if (folder === undefined)
    return previous ? previousHistory(previous) : undefined;
  try {
    const latest = readdirSync(folder, { withFileTypes: true })
      .filter((file) => /^\d{4}-\d{2}-\d{2}\.json$/.test(file.name))
      .sort((a, b) => a.name.localeCompare(b.name))
      .at(-1);
    if (!latest?.isFile()) return undefined;
    const archive = object(
      JSON.parse(readFileSync(join(folder, latest.name), "utf8")),
    );
    if (
      archive.schemaVersion !== 2 ||
      !validObservationTime(archive.observedAt) ||
      !Array.isArray(archive.entries) ||
      !archive.entries.every(validReportEntry) ||
      !Array.isArray(archive.issues) ||
      archive.issues.length ||
      object(archive.activity).available !== true
    )
      return undefined;
    const bytes = object(archive.disk).freeBytes;
    return typeof bytes === "number" &&
      Number.isSafeInteger(bytes) &&
      bytes >= 0
      ? historyFromPlan(archive)
      : undefined;
  } catch {
    // A manual report can still start a new history observation.
    return undefined;
  }
}

export function validObservationTime(value: unknown): boolean {
  if (
    typeof value !== "string" ||
    !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?Z$/.test(value)
  )
    return false;
  const timestamp = Date.parse(value);
  return (
    Number.isFinite(timestamp) &&
    new Date(timestamp).toISOString().slice(0, 19) === value.slice(0, 19)
  );
}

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

export function historyFromPlan(input: unknown): DockerHistory | undefined {
  const report = object(input);
  if (report.mode !== "plan" || !report.dockerHistory) return;
  if (Array.isArray(report.issues) && report.issues.length) return;
  const data = object(report.dockerHistory);
  if (
    !Array.isArray(data.objects) ||
    data.observedAt !== report.observedAt ||
    typeof data.observedAt !== "string"
  )
    throw new Error("Invalid Docker history");
  return {
    observedAt: data.observedAt,
    objects: data.objects as Sample[],
    ...(typeof data.engineId === "string" ? { engineId: data.engineId } : {}),
  };
}

export function images(run: Command): string[] {
  const result = run("docker", [
    "--context",
    "orbstack",
    "image",
    "ls",
    "--all",
    "--no-trunc",
    "--format",
    "{{.ID}}",
  ]);
  const ids = new Set(result.output.split(/\s+/).filter(Boolean));
  if (
    result.status !== 0 ||
    [...ids].some((id) => !/^sha256:[a-f0-9]{64}$/.test(id))
  )
    throw new Error("Image inventory unavailable");
  return [...ids];
}

interface Observation {
  id: string;
  status: string;
  image: string;
  stoppedAt: number | null;
}
function observer(now: number, previous?: DockerHistory) {
  const stamp = new Date(now).toISOString();
  const last = Date.parse(previous?.observedAt ?? "");
  const continuous = now > last && now - last <= 36 * 3600_000;
  const old = new Map(
    continuous ? previous?.objects.map((x) => [x.kind + x.id, x]) : [],
  );
  function observe(
    kind: Sample["kind"],
    id: string,
    state: string,
    used: number | null,
  ): Sample {
    const prior = old.get(kind + id);
    const since =
      prior?.state === state && Date.parse(prior.since) <= last
        ? prior.since
        : stamp;
    return {
      kind,
      id,
      state,
      firstSeen: prior?.firstSeen ?? stamp,
      since,
      lastUsed:
        used === null
          ? (prior?.lastUsed ?? null)
          : new Date(used).toISOString(),
      review:
        kind === "image" &&
        state === "unreferenced" &&
        now - Date.parse(since) >= 30 * dayMs,
    };
  }
  return observe;
}
export function history(
  now: number,
  containers: Observation[],
  ids: string[],
  previous?: DockerHistory,
): DockerHistory {
  const observe = observer(now, previous);
  const stamp = new Date(now).toISOString();
  const refs = new Set(containers.map((c) => c.image));
  if ([...refs].some((id) => !ids.includes(id)))
    throw new Error("Missing referenced image");
  return {
    observedAt: stamp,
    objects: [
      ...containers.map((c) =>
        observe(
          "container",
          c.id,
          c.status,
          c.status === "running" ? now : c.stoppedAt,
        ),
      ),
      ...ids.map((id) =>
        observe(
          "image",
          id,
          refs.has(id) ? "referenced" : "unreferenced",
          refs.has(id) ? now : null,
        ),
      ),
    ],
  };
}
