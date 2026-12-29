import { type Command } from "./system.js";
import { dayMs, imageReviewDays, type Entry } from "./model.js";
import { object } from "./config.js";

interface Sample {
  id: string;
  kind: "container" | "image";
  state: string;
  firstSeen: string;
  since: string;
  lastUsed: string | null;
  review: boolean;
  image?: string;
}
export interface DockerHistory {
  observedAt: string;
  objects: Sample[];
  engineId: string;
}

// Newest first. A standalone plan provides exactly one observation.
export type HistorySource = Iterable<DockerHistory> | DockerHistory;
const imageId = /^sha256:[a-f0-9]{64}$/;
const minimumDays = imageReviewDays;
export const shortHistory = `Less than ${minimumDays} days continuously unreferenced`;
const maxGap = 36 * 3_600_000;

export function validObservationTime(value: unknown): value is string {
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

function sample(
  stamp: string,
  kind: Sample["kind"],
  id: string,
  state: string,
  lastUsed: string | null,
): Sample {
  return {
    kind,
    id,
    state,
    firstSeen: stamp,
    since: stamp,
    lastUsed,
    review: false,
  };
}

// Discard derived timestamps and decisions at the archive boundary. Only
// object identity, observed state and the report's own instant are evidence.
function readSample(input: unknown, stamp: string): Sample {
  const { kind, id, state, image, lastUsed } = object(input);
  if (typeof id === "string" && typeof state === "string") {
    if (
      kind === "image" &&
      imageId.test(id) &&
      (state === "referenced" || state === "unreferenced")
    )
      return sample(
        stamp,
        kind,
        id,
        state,
        state === "referenced" ? stamp : null,
      );
    if (
      kind === "container" &&
      /^[0-9a-f]{64}$/.test(id) &&
      state &&
      (image === undefined ||
        (typeof image === "string" && imageId.test(image)))
    ) {
      const used = validObservationTime(lastUsed) ? lastUsed : null;
      const record = sample(stamp, kind, id, state, used);
      if (image !== undefined) record.image = image;
      return record;
    }
  }
  throw new Error("Invalid Docker history object");
}

export function historyFromPlan(input: unknown): DockerHistory | undefined {
  const report = object(input);
  if (report.mode !== "plan" || !report.dockerHistory) return;
  if (Array.isArray(report.issues) && report.issues.length) return;
  const { objects, observedAt, engineId } = object(report.dockerHistory);
  if (
    !Array.isArray(objects) ||
    observedAt !== report.observedAt ||
    !validObservationTime(observedAt) ||
    typeof engineId !== "string" ||
    !/^[a-zA-Z0-9:_-]{8,128}$/.test(engineId)
  )
    throw new Error("Invalid Docker history");
  const rows = objects.map((row) => readSample(row, observedAt));
  const states = new Map(rows.map((row) => [row.id, row.state]));
  if (
    states.size !== rows.length ||
    rows.some((row) => row.image && states.get(row.image) !== "referenced")
  )
    throw new Error("Ambiguous Docker references");
  return { observedAt, engineId, objects: rows };
}

// Walk back only through consecutive, independent observations. Once a row
// disappears it cannot borrow an older interval if the same ID reappears.
export function replay(current: DockerHistory, previous: HistorySource = []) {
  const live = new Map(current.objects.map((row) => [row.id, row]));
  for (const row of live.values()) {
    row.firstSeen = current.observedAt;
    row.since = current.observedAt;
  }
  const now = Date.parse(current.observedAt);
  let next = now;
  const source = Symbol.iterator in previous ? previous : [previous];
  for (const record of source) {
    const stamp = record.observedAt;
    const when = Date.parse(stamp);
    if (
      record.engineId !== current.engineId ||
      !validObservationTime(stamp) ||
      next <= when ||
      next - when > maxGap
    )
      break;
    const older = new Map(record.objects.map((row) => [row.id, row]));
    if (older.size !== record.objects.length) break;
    for (const [id, row] of live) {
      const prior = older.get(id);
      if (!prior || prior.kind !== row.kind) {
        live.delete(id);
        continue;
      }
      row.firstSeen = stamp;
      if (row.state === prior.state && Date.parse(row.since) === next)
        row.since = stamp;
      if (
        (row.kind === "image" && prior.state === "referenced") ||
        (row.kind === "container" && prior.state === "running")
      )
        row.lastUsed ??= stamp;
      if (
        row.kind === "container" &&
        prior.lastUsed &&
        validObservationTime(prior.lastUsed) &&
        Date.parse(prior.lastUsed) <= when
      )
        row.lastUsed ??= prior.lastUsed;
    }
    if (!live.size) break;
    next = when;
  }
  for (const row of current.objects)
    row.review =
      row.kind === "image" &&
      row.state === "unreferenced" &&
      now - Date.parse(row.since) >= minimumDays * dayMs;
  return current;
}

export function imageEntry({ id, state, since, review }: Sample): Entry {
  return {
    resource: "image",
    target: id,
    action: "review",
    decision: review ? "candidate" : "hold",
    reasons: [
      state === "referenced"
        ? "Referenced by a container"
        : review
          ? `Observed unreferenced since ${since}`
          : `Observed unreferenced since ${since}, fewer than ${minimumDays} days`,
    ],
    lastActivityAt: null,
    estimatedBytes: null,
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
  if (result.status !== 0 || [...ids].some((id) => !imageId.test(id)))
    throw new Error("Image inventory unavailable");
  return [...ids];
}

interface Observation {
  id: string;
  status: string;
  image: string;
  stoppedAt: number | null;
}

export function history(
  now: number,
  containers: Observation[],
  ids: string[],
  engineId: string,
  previous?: HistorySource,
): DockerHistory {
  const stamp = new Date(now).toISOString();
  const refs = new Set(containers.map((c) => c.image));
  if ([...refs].some((id) => !ids.includes(id)))
    throw new Error("Missing referenced image");
  const objects = [
    ...containers.map((c) => {
      const used = c.status === "running" ? now : c.stoppedAt;
      const last = used === null ? null : new Date(used).toISOString();
      return {
        ...sample(stamp, "container", c.id, c.status, last),
        image: c.image,
      };
    }),
    ...ids.map((id) => {
      const state = refs.has(id) ? "referenced" : "unreferenced";
      return sample(stamp, "image", id, state, refs.has(id) ? stamp : null);
    }),
  ];
  return replay({ observedAt: stamp, engineId, objects }, previous);
}
