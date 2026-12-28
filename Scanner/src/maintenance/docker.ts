import { object, type Config } from "./config.js";
import {
  atLeastDaysOld,
  decision,
  iso,
  type Entry,
  type Inventory,
} from "./model.js";
import { type Command } from "./system.js";

import { images, history, type DockerHistory } from "./history.js";
interface Container {
  image: string;
  binds: string[];
  id: string;
  name: string;
  status: string;
  disposable: boolean;
  stoppedAt: number | null;
  expiresAt: number | null;
  mounted: boolean;
  restarts: boolean;
  bytes: number | null;
}

const prefix = ["--context", "orbstack"];
const fields = [
  ".Id",
  ".Name",
  ".State.Status",
  ".State.FinishedAt",
  ".Config.Labels",
  ".Mounts",
  ".HostConfig.RestartPolicy.Name",
  ".SizeRw",
  ".Image",
];

// Select fields at the engine so process output contains neither env vars nor logs.
const inspectionFormat = fields.map((key) => `{{json ${key}}}`).join("\t");

function date(value: unknown): number | null {
  if (
    typeof value !== "string" ||
    !/^\d{4}-\d\d-\d\dT.*Z$/.test(value) ||
    value.startsWith("0001-")
  ) {
    return null;
  }
  const timestamp = Date.parse(value);
  return Number.isFinite(timestamp) ? timestamp : null;
}

function container(line: string): Container {
  const data: unknown[] = line.split("\t").map((part) => JSON.parse(part));
  const [id, name, status, finish, rawLabels, mounts, restart, size, image] =
    data;
  if (
    typeof image !== "string" ||
    !/^sha256:[a-f0-9]{64}$/.test(image) ||
    typeof id !== "string" ||
    !/^[0-9a-f]{64}$/.test(id) ||
    typeof name !== "string" ||
    typeof status !== "string" ||
    !(mounts === null || Array.isArray(mounts)) ||
    typeof restart !== "string"
  ) {
    throw new Error("Container metadata incomplete");
  }
  const labels = rawLabels === null ? {} : object(rawLabels);
  return {
    id,
    image,
    binds: (mounts ?? []).flatMap((m) => {
      const v = object(m);
      if (v.Type !== "bind") return [];
      if (typeof v.Source !== "string" || !v.Source.startsWith("/"))
        throw new Error("Unknown bind");
      return [v.Source];
    }),
    name,
    status,
    stoppedAt: date(finish),
    expiresAt: date(labels["maintenance.expires-at"]),
    disposable: labels["maintenance.disposable"] === "true",
    mounted: Boolean(mounts?.length),
    restarts: !["", "no"].includes(restart),
    bytes:
      typeof size === "number" && Number.isSafeInteger(size) && size >= 0
        ? size
        : null,
  };
}

function utcExpiry(when: number | null, now: number): boolean {
  return when !== null && when <= now;
}

function classify(item: Container, config: Config, now: number): Entry {
  const running = item.status === "running";
  const reasons: string[] = [];
  if (!item.disposable) reasons.push("Container is not labeled disposable");
  if (item.mounted) reasons.push("Container has mounts");
  if (item.restarts) reasons.push("Container has a restart policy");
  if (running && !utcExpiry(item.expiresAt, now))
    reasons.push("No expired disposable-job lease");
  if (!running && item.status !== "exited")
    reasons.push("Container is neither running nor exited");
  if (
    item.status === "exited" &&
    !atLeastDaysOld(item.stoppedAt, config.stoppedDays, now)
  ) {
    reasons.push(
      item.stoppedAt === null
        ? "Stop time unavailable"
        : `Stopped fewer than ${config.stoppedDays} days ago`,
    );
  }
  return {
    resource: "container",
    target: `${item.name} (${item.id})`,
    decision: decision(reasons),
    action: running ? "stop" : "remove",
    reasons: reasons.length
      ? reasons
      : [
          running
            ? "Disposable job expires before this run"
            : `Disposable container stopped at least ${config.stoppedDays} days ago`,
        ],
    lastActivityAt: iso(running ? null : item.stoppedAt),
    estimatedBytes: running ? null : item.bytes,
  };
}

function localContext(run: Command): boolean {
  const endpoint = run("docker", [
    ...prefix,
    "context",
    "inspect",
    "orbstack",
    "--format",
    "{{json .Endpoints.docker.Host}}",
  ]);
  if (endpoint.status !== 0) return false;
  try {
    const host: unknown = JSON.parse(endpoint.output);
    return typeof host === "string" && /^unix:\/\/\/[^\r\n]+$/.test(host);
  } catch {
    return false;
  }
}

function inspectContainers(run: Command, ids: string[]): Container[] {
  const output: Container[] = [];
  for (let i = 0; i < ids.length; i += 32) {
    const batch = ids.slice(i, i + 32);
    const read = run("docker", [
      ...prefix,
      "container",
      "inspect",
      "--size",
      "--format",
      inspectionFormat,
      ...batch,
    ]);
    if (read.status !== 0) throw new Error("Docker inspect failed");
    const rows = read.output.trimEnd().split("\n").map(container);
    if (
      rows
        .map((row) => row.id)
        .sort()
        .join("\n") !== batch.toSorted().join("\n")
    ) {
      throw new Error("Docker container list changed");
    }
    output.push(...rows);
  }
  return output;
}

function engineIdentity(run: Command): string | null {
  const state = run("docker", [...prefix, "info", "--format", "{{.ID}}"]);
  const id = state.output.trim();
  return state.status === 0 && /^[a-zA-Z0-9:_-]{8,128}$/.test(id) ? id : null;
}

function containerIds(run: Command) {
  const list = run("docker", [
    ...prefix,
    "container",
    "ls",
    "--all",
    "--no-trunc",
    "--format",
    "{{.ID}}",
  ]);
  const ids = list.output.split(/\s+/).filter(Boolean).sort();
  if (list.status !== 0 || ids.some((id) => !/^[0-9a-f]{64}$/.test(id)))
    throw new Error("Docker container list unavailable");
  return ids;
}

export interface DockerUsage {
  type: string;
  size: string;
  reclaimable: string;
}

function usage(run: Command): DockerUsage[] {
  const result = run("docker", [
    ...prefix,
    "system",
    "df",
    "--format",
    "{{json .}}",
  ]);
  if (result.status !== 0 || !result.output.trim())
    throw new Error("Usage unavailable");
  return result.output
    .trimEnd()
    .split("\n")
    .map((line) => {
      const row = object(JSON.parse(line));
      if (
        typeof row.Type !== "string" ||
        typeof row.Size !== "string" ||
        typeof row.Reclaimable !== "string"
      ) {
        throw new Error("Invalid Docker disk usage");
      }
      return { type: row.Type, size: row.Size, reclaimable: row.Reclaimable };
    });
}

export function inventoryDocker(
  config: Config,
  run: Command,
  now: number,
  previous?: DockerHistory,
) {
  const result: Inventory & {
    usage: DockerUsage[];
    binds: string[];
    dockerHistory?: DockerHistory;
  } = {
    binds: [],
    entries: [],
    issues: [],
    usage: [],
  };
  if (!config.orbStack) return result;
  const engineId = localContext(run) ? engineIdentity(run) : null;
  if (!engineId) {
    result.issues.push(
      "Local OrbStack Docker context or engine identity unavailable",
    );
    return result;
  }
  try {
    const ids = containerIds(run);
    const items = inspectContainers(run, ids);
    result.binds = items.flatMap((item) => item.binds);
    result.entries = items.map((item) => classify(item, config, now));
    try {
      result.dockerHistory = {
        ...history(
          now,
          items,
          images(run),
          previous?.engineId === engineId ? previous : undefined,
        ),
        engineId,
      };
    } catch {
      result.issues.push("OrbStack image history unavailable");
    }
    if (containerIds(run).join("\n") !== ids.join("\n"))
      throw new Error("Docker container list changed");
  } catch {
    result.issues.push(
      "OrbStack container inventory unavailable or changed during inspection",
    );
  }
  try {
    result.usage = usage(run);
  } catch {
    result.issues.push("OrbStack disk usage unavailable");
  }
  if (engineIdentity(run) !== engineId)
    result.issues.push("OrbStack engine changed during inventory");
  if (result.issues.length) delete result.dockerHistory;
  return result;
}
