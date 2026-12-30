import { existsSync, readFileSync, readdirSync, realpathSync } from "node:fs";
import { join, isAbsolute, normalize } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { type Activity } from "./activity.js";
import { type Config, object } from "./config.js";
import { beneath } from "./system.js";

function open(root: string, file: string) {
  const db = new DatabaseSync(join(root, file + ".sqlite"), { readOnly: true });
  db.exec("PRAGMA query_only=ON; PRAGMA busy_timeout=5000; BEGIN");
  return db;
}

function pins(root: string) {
  const value = object(
    JSON.parse(readFileSync(join(root, ".codex-global-state.json"), "utf8")),
  )["pinned-thread-ids"];
  if (!Array.isArray(value) || !value.every((x) => typeof x === "string"))
    throw new Error("Missing pinned thread inventory");
  return new Set<string>(value);
}

function schedules(root: string) {
  const dir = join(root, "automations");
  return readdirSync(dir, { withFileTypes: true })
    .filter((e) => e.isDirectory())
    .map((e) => {
      const file = join(dir, e.name, "automation.toml");
      if (!existsSync(file)) return "";
      const text = readFileSync(file, "utf8");
      return /^status\s*=\s*"ACTIVE"/m.test(text) ? text : "";
    })
    .join("\n");
}

function canonical(cwd: string) {
  try {
    return realpathSync(cwd);
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === "ENOENT") return normalize(cwd);
    throw e;
  }
}

type Thread = {
  id: string;
  cwd: string;
  source: string;
  is_pinned: number;
  has_user_event: number;
  updated: number;
  recent: number;
};
type Turn = {
  status: string;
  completed_at: number | null;
  started_at: number | null;
};

export function classifyThread(row: Thread, turns: Turn[], now: number) {
  const latest = turns[0];
  const ended = Number(latest?.completed_at);
  const last = Math.max(row.updated, row.recent, ended * 1000);
  const automated =
    !row.has_user_event &&
    (row.source === "exec" || row.source === '{"subagent":"review"}');
  const human = !!row.has_user_event || ["vscode", "cli"].includes(row.source);
  const terminal =
    latest &&
    ["completed", "failed"].includes(latest.status) &&
    Number.isSafeInteger(ended) &&
    ended > 0 &&
    turns.every(
      (t) =>
        t.started_at !== null &&
        t.started_at <= ended &&
        (t.completed_at ?? 0) <= ended,
    );
  const known = Number.isFinite(last) && last > 0 && last <= now;
  return {
    automated,
    protected: !!row.is_pinned || !known || !terminal || (!automated && !human),
    lastActivity: known ? last : null,
  };
}

function inventory(
  paths: readonly string[],
  root: string,
  now: number,
  databases: DatabaseSync[],
) {
  const [state, history, goals, queue] = databases;
  const rows = state!
    .prepare(
      `SELECT id,cwd,source,is_pinned,has_user_event,
 coalesce(updated_at_ms,updated_at*1000) updated,
 coalesce(recency_at_ms,recency_at*1000,0) recent FROM threads WHERE cwd<>''`,
    )
    .all() as Thread[];
  if (!rows.length) throw new Error("Empty chat inventory");
  const pinned = pins(root);
  const scheduled = schedules(root);
  const protectedIds = new Set(
    [
      ...goals!
        .prepare(
          "SELECT thread_id FROM thread_goals WHERE status NOT IN ('complete','completed','cancelled','canceled')",
        )
        .all(),
      ...queue!.prepare("SELECT thread_id FROM queued_items").all(),
    ].map((r) => r.thread_id),
  );
  const query = history!.prepare(
    "SELECT status,started_at,completed_at FROM thread_turns WHERE thread_id=? ORDER BY rollout_ordinal DESC",
  );
  const result: Activity[] = [];
  for (const row of rows) {
    const pin = pinned.delete(row.id);
    if (!isAbsolute(row.cwd)) continue;
    const path = canonical(row.cwd);
    if (!paths.some((r) => beneath(path, r))) continue;
    const info = classifyThread(row, query.all(row.id) as Turn[], now);
    const protectedChat =
      pin ||
      protectedIds.has(row.id) ||
      scheduled.includes(row.id) ||
      scheduled.includes(path);
    result.push({ ...info, path, protected: info.protected || protectedChat });
  }
  if (pinned.size) throw new Error("Unknown pinned chat");
  return Object.assign(result, { activeSchedules: scheduled });
}

export function codexActivity(
  config: Config,
  root: string,
  now: number,
  paths: readonly string[] = config.repositories.flatMap(
    (repo) => repo.worktreeRoots,
  ),
): Activity[] | null {
  const dbs: DatabaseSync[] = [];
  try {
    for (const file of ["state_5", "thread_history_1", "goals_1", "queue_1"])
      dbs.push(open(root, file));
    return inventory(paths, root, now, dbs);
  } catch {
    return null;
  } finally {
    for (const db of dbs) db.close();
  }
}
