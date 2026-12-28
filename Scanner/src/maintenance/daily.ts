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
import { command } from "./system.js";
import { dayMs } from "./model.js";

const timezone = "America/Phoenix";
const date = new Intl.DateTimeFormat("sv-SE", { timeZone: timezone });
export function daily(
  dir: string,
  configFile: string,
  now: number,
  run = command,
) {
  const day = date.format(now);
  const target = join(dir, day + ".json");
  if (existsSync(target)) return 0;
  const prior = join(dir, date.format(now - dayMs) + ".json");
  let history;
  let invalid = false;
  try {
    if (existsSync(prior)) history = previousHistory(prior);
  } catch {
    invalid = true;
  }
  const result = report(loadConfig(configFile), run, now, history);
  if (invalid)
    result.issues.push(
      "Yesterday's Docker history unreadable; restarting observations",
    );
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
  return result.issues.length ? 2 : 0;
}
export function scheduled() {
  return daily(
    join(homedir(), ".local/state/engineering-managers/maintenance/daily"),
    defaultConfigPath,
    Date.now(),
  );
}
