import { readFileSync, rmSync, realpathSync } from "node:fs";
import { basename, dirname } from "node:path";
import { isDeepStrictEqual } from "node:util";
import { createInterface } from "node:readline/promises";
import { randomBytes } from "node:crypto";
import { defaultConfigPath, loadConfig, object } from "./config.js";
import { codexActivity } from "./codex.js";
import { activityForTree } from "./activity.js";
import { inventoryDocker } from "./docker.js";
import { homedir } from "node:os";
import { join } from "node:path";
import { git, inspectCheckout, worktrees } from "./git-inventory.js";
import { identity, inspectFiles } from "./identity.js";
import { dayMs, type Entry } from "./model.js";
import { report } from "./report.js";
import { activePaths, beneath, command } from "./system.js";

type Target = Entry & { approval: NonNullable<Entry["approval"]> };
function candidate(e: Entry): e is Target {
  return (
    e.resource === "generated-output" &&
    e.decision === "candidate" &&
    e.action === "remove" &&
    !!e.approval
  );
}

export function manifest(input: unknown, now: number): Target[] {
  const data = object(input);
  const age = now - Date.parse(String(data.observedAt));
  if (
    data.mode !== "plan" ||
    data.schemaVersion !== 2 ||
    !(age >= 0 && age <= dayMs) ||
    !Array.isArray(data.issues) ||
    data.issues.length ||
    !Array.isArray(data.entries)
  )
    throw new Error("Require a complete plan from the last 24 hours");
  const selected = (data.entries as Entry[]).filter(candidate);
  const seen = new Set<string>();
  for (const { target, approval } of selected) {
    if (
      !beneath(target, approval.root) ||
      target === approval.root ||
      !["node_modules", ".next", ".next-local"].includes(basename(target)) ||
      seen.has(target)
    )
      throw new Error("Invalid generated-output list");
    seen.add(target);
  }
  if (!selected.length) throw new Error("No eligible generated output");
  return selected;
}

async function confirm(selected: Target[]) {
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

function rescan(root: string) {
  const config = loadConfig(defaultConfigPath);
  if (config.activityFile || !config.orbStack)
    throw new Error("Apply requires live Codex and OrbStack checks");
  const scan = report(config, command, Date.now(), undefined, new Set([root]));
  if (scan.issues.length) throw new Error("Incomplete fresh inventory");
  return scan.entries;
}

function stillIdle(row: Target) {
  const root = row.approval.root;
  const config = loadConfig(defaultConfigPath);
  const project = config.repositories.find((p) => p.path === row.project);
  if (
    !project ||
    !project.worktreeRoots.some((p) => beneath(root, p)) ||
    config.protectedPaths.some((p) => beneath(p, root) || beneath(root, p)) ||
    !config.orbStack ||
    config.activityFile
  )
    return false;
  const trees = config.repositories.flatMap((repo) =>
    worktrees(command, repo.path),
  );
  if (
    !trees.some(
      (t) =>
        t.path === root &&
        !t.guarded &&
        !t.main &&
        t.head === row.approval.head,
    ) ||
    trees.some((t) => t.path !== root && beneath(t.path, root))
  )
    return false;
  const now = Date.now();
  const activity = codexActivity(config, join(homedir(), ".codex"), now);
  const chat = activityForTree(activity, root);
  if (
    !activity ||
    chat.protected ||
    chat.automated !== (row.activityKind === "automated") ||
    (chat.lastActivity ?? 0) > Date.parse(row.lastActivityAt!)
  )
    return false;
  const docker = inventoryDocker(config, command, now);
  if (
    docker.issues.length ||
    docker.binds.some((b) => beneath(b, root) || beneath(root, b))
  )
    return false;
  const facts = inspectCheckout(command, root);
  return (
    !(
      facts.changed ||
      facts.untracked ||
      facts.hasSubmodules ||
      facts.operationInProgress
    ) && facts.generated.includes(row.target)
  );
}
function remove(row: Target) {
  const { target, approval } = row;
  const root = approval.root;
  const head = git(command, root, "rev-parse", "HEAD");
  const ignored = git(command, root, "check-ignore", "-q", "--", target);
  const files = git(command, root, "ls-files", "-z", "--", target);
  if (
    head.status !== 0 ||
    head.output.trim() !== approval.head ||
    ignored.status !== 0 ||
    files.status !== 0 ||
    files.output ||
    !stillIdle(row)
  )
    return false;
  const paths = activePaths(command);
  if (!paths || [...paths].some((p) => beneath(p, root))) return false;
  if (inspectFiles(target, false).fingerprint !== approval.outputFingerprint)
    return false;
  const saved = process.cwd();
  try {
    process.chdir(dirname(target));
    if (
      realpathSync(".") !== dirname(target) ||
      identity(root) !== approval.rootId ||
      identity(target) !== approval.targetId
    )
      return false;
    rmSync(basename(target), { recursive: true, force: false });
    return true;
  } finally {
    process.chdir(saved);
  }
}

export async function applyPlan(
  input: unknown,
  services = { confirm, rescan, remove },
) {
  const selected = manifest(input, Date.now());
  if (!(await services.confirm(selected))) throw new Error("Approval declined");
  const results = [];
  for (const [root, rows] of Object.entries(
    Object.groupBy(selected, (e) => e.approval.root),
  )) {
    const start = Date.now();
    let current: Entry[];
    try {
      current = services.rescan(root);
    } catch {
      for (const row of rows ?? [])
        results.push({
          target: row.target,
          status: "held",
          reason: "Fresh inventory unavailable",
        });
      continue;
    }
    for (const row of rows ?? []) {
      const matches = current.filter(
        (e) => candidate(e) && isDeepStrictEqual(e, row),
      );
      if (
        matches.length !== 1 ||
        Date.now() - start > 60_000 ||
        Date.now() - Date.parse(String(object(input).observedAt)) > dayMs
      ) {
        results.push({ target: row.target, status: "held" });
        continue;
      }
      try {
        const removed = services.remove(matches[0] as Target);
        results.push({
          target: row.target,
          status: removed ? "removed" : "held",
        });
      } catch {
        results.push({
          target: row.target,
          status: "error",
          reason: "Check for partial removal",
        });
        current = [];
      }
    }
  }
  return results;
}

export async function cleanup(file: string) {
  const results = await applyPlan(JSON.parse(readFileSync(file, "utf8")));
  console.log(JSON.stringify({ mode: "apply", results }));
  return results.some((r) => r.status !== "removed") ? 2 : 0;
}
