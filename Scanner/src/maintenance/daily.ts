import {
  existsSync,
  mkdirSync,
  writeFileSync,
  linkSync,
  unlinkSync,
} from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { randomUUID } from "node:crypto";
import { defaultConfigPath, loadConfig } from "./config.js";
import { previousHistory } from "./history.js";
import { report } from "./report.js";
import type { Command } from "./system.js";
import { dayMs } from "./model.js";
import { runScan, ScanFailure } from "./scan-run.js";

const timezone = "America/Phoenix";
const date = new Intl.DateTimeFormat("sv-SE", { timeZone: timezone });
export function daily(
  dir: string,
  configFile: string,
  requestedAt: number,
  run?: Command,
  clock = Date.now,
) {
  const day = date.format(requestedAt);
  const target = join(dir, day + ".json");
  const prior = join(dir, date.format(requestedAt - dayMs) + ".json");
  return runScan("scheduled", (inventory) => {
    if (existsSync(target)) return { status: 0, outcome: "already-written" };
    const result = collect(configFile, prior, clock, run ?? inventory);
    try {
      publish(dir, target, day, result);
    } catch {
      throw new ScanFailure("publication-failed");
    }
    return result.issues.length
      ? { status: 2, outcome: "incomplete" }
      : { status: 0, outcome: "complete" };
  });
}

function collect(
  configFile: string,
  prior: string,
  clock: () => number,
  run: Command,
) {
  let history;
  let invalid = false;
  try {
    if (existsSync(prior)) history = previousHistory(prior);
  } catch {
    invalid = true;
  }
  const result = report(loadConfig(configFile), run, clock(), history);
  if (invalid)
    result.issues.push(
      "Yesterday's Docker history unreadable; restarting observations",
    );
  return result;
}

function publish(
  dir: string,
  target: string,
  day: string,
  result: ReturnType<typeof report>,
) {
  const candidates = result.entries.filter(
    (e) => e.decision === "candidate",
  ).length;
  const monitoring = { day, timezone, candidates, activity: result.activity };
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  const tmp = target + "." + randomUUID() + ".pending";
  writeFileSync(
    tmp,
    JSON.stringify({ ...result, monitoring }, null, 2) + "\n",
    { flag: "wx", mode: 0o600 },
  );
  try {
    linkSync(tmp, target);
  } finally {
    unlinkSync(tmp);
  }
  console.log(
    day,
    "report-only",
    candidates,
    "candidates",
    result.issues.length,
    "issues",
  );
}
export function scheduled() {
  return daily(
    join(homedir(), ".local/state/engineering-managers/maintenance/daily"),
    defaultConfigPath,
    Date.now(),
  );
}
