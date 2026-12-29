import { dependencyHold, trackedDependencies } from "./dependencies.js";
import { bindCheckout, entry } from "./entry.js";
import { identity, inspectFiles } from "./identity.js";
import { activityForTree, type Activity } from "./activity.js";
import { type Config, type Repository } from "./config.js";
import {
  inspectCheckout,
  published,
  worktrees,
  type Worktree,
} from "./git-inventory.js";
import {
  atLeastDaysOld,
  generatedMinimum,
  type Entry,
  type Inventory,
} from "./model.js";
import {
  allocatedBytes,
  beneath,
  canonicalDir,
  generatedContentsHold,
  type Command,
} from "./system.js";

interface Inspection {
  config: Config;
  run: Command;
  now: number;
  open: Set<string> | null;
  allPaths: string[];
  activity: Activity[] | null;
}

function baseHold(
  tree: Worktree,
  project: Repository,
  scan: Inspection,
): string[] {
  const { path } = tree;
  if (tree.main) return ["Primary worktree"];
  if (!project.worktreeRoots.some((root) => beneath(path, root))) {
    return ["Outside allowed worktree roots"];
  }
  if (scan.config.protectedPaths.some((root) => beneath(path, root))) {
    return ["Protected path"];
  }
  if (tree.guarded) return ["Git marks the worktree locked or prunable"];
  if (!canonicalDir(path)) return ["Worktree path missing or noncanonical"];
  return [];
}

function activityReasons(
  tree: Worktree,
  time: number | null,
  operation: boolean,
  scan: Inspection,
): string[] {
  if (operation) return ["Git operation in progress"];
  if (!scan.open) return ["Running process inventory unavailable"];
  if ([...scan.open].some((path) => beneath(path, tree.path))) {
    return ["A process is using this worktree"];
  }
  if (time === null) return ["Last activity could not be established"];
  return [];
}

function wholeReasons(
  tree: Worktree,
  project: Repository,
  scan: Inspection,
  facts: ReturnType<typeof inspectCheckout>,
): string[] {
  const reasons: string[] = [];
  if (scan.config.codexWorktreeRoots.some((root) => beneath(tree.path, root))) {
    reasons.push("Checkout lifecycle managed by Codex");
  }
  if (!atLeastDaysOld(facts.lastActivity, scan.config.worktreeDays, scan.now)) {
    reasons.push(
      `Worktree idle for fewer than ${scan.config.worktreeDays} days`,
    );
  }
  if (
    nested(tree.path, scan.allPaths) ||
    nested(tree.path, scan.config.protectedPaths)
  ) {
    reasons.push("Worktree contains a nested checkout or protected path");
  }
  if (facts.changed || facts.privateFiles || facts.hasSubmodules) {
    reasons.push(
      "Local changes, files outside the build allowlist, or submodules",
    );
  }
  if (!reasons.length && trackedDependencies(scan.run, tree.path))
    reasons.push("Tracked or unknown dependency files");
  if (!published(scan.run, project.path, tree.head, project.publishedRef)) {
    reasons.push(
      "HEAD reachability on the configured remote-tracking ref is unverified",
    );
  }
  return reasons;
}

function nested(path: string, allPaths: string[]): boolean {
  return allPaths.some((child) => child !== path && beneath(child, path));
}

function generatedEntry(
  tree: Worktree,
  path: string,
  project: Repository,
  scan: Inspection,
  { last, activity, days, observed, fingerprint }: ReturnType<typeof assess>,
): Entry {
  const reasons = [...activity];
  if (!atLeastDaysOld(last, days, scan.now)) {
    reasons.push(`Worktree idle for fewer than ${days} days`);
  }
  if (
    !canonicalDir(path) ||
    scan.allPaths.some((root) => beneath(root, path)) ||
    scan.config.protectedPaths.some(
      (root) => beneath(path, root) || beneath(root, path),
    )
  ) {
    reasons.push(
      "Generated path is noncanonical or overlaps protected data or a checkout",
    );
  }
  if (!reasons.length) {
    const hold =
      generatedContentsHold(path) ?? dependencyHold(scan.run, tree, path);
    if (hold) reasons.push(hold);
  }
  const row = entry(
    path,
    project,
    "generated-output",
    reasons,
    last,
    reasons.length ? null : allocatedBytes(path, scan.run),
    `Allowlisted Git-ignored output, idle at least ${days} days`,
  );
  row.activityKind = observed.automated ? "automated" : "human-or-unattributed";
  if (row.decision === "candidate" && tree.head && fingerprint) {
    row.approval = {
      root: tree.path,
      head: tree.head,
      rootId: identity(tree.path),
      targetId: identity(path),
      fingerprint,
      outputFingerprint: inspectFiles(path, false).fingerprint,
    };
  }
  return row;
}

function assess(
  tree: Worktree,
  facts: ReturnType<typeof inspectCheckout>,
  scan: Inspection,
) {
  const observed = activityForTree(scan.activity, tree.path);
  const time =
    Math.max(facts.lastActivity ?? 0, observed.lastActivity ?? 0) || null;
  const activity = activityReasons(
    tree,
    facts.lastActivity,
    facts.operationInProgress,
    scan,
  );
  if (observed.protected)
    activity.push(
      "An active or pinned chat uses this worktree, or its status is unknown",
    );
  if (scan.activity === null)
    activity.push("Fresh chat activity snapshot unavailable");
  const days = generatedMinimum(scan.config.generatedDays, observed.automated);
  const inspectionDays = Math.min(days, scan.config.worktreeDays);
  let fingerprint = "";
  let last = time;
  if (!activity.length && atLeastDaysOld(time, inspectionDays, scan.now)) {
    try {
      const files = inspectFiles(tree.path);
      fingerprint = files.fingerprint;
      last = Math.max(time ?? 0, files.latest);
    } catch (e) {
      activity.push(
        e instanceof Error && e.message.includes("nested Git")
          ? e.message
          : "File inventory incomplete",
      );
    }
  }
  return { observed, activity, last, days, fingerprint };
}

function inspect(
  tree: Worktree,
  project: Repository,
  scan: Inspection,
): Entry[] {
  const preflight = baseHold(tree, project, scan);
  if (preflight.length)
    return [entry(tree.path, project, "worktree", preflight, null)];
  const facts = inspectCheckout(scan.run, tree.path);
  const assessment = assess(tree, facts, scan);
  const { observed, activity, fingerprint } = assessment;
  facts.lastActivity = assessment.last;
  const whole = activity.length
    ? [...activity]
    : wholeReasons(tree, project, scan, facts);
  if (facts.changed || facts.untracked || facts.hasSubmodules)
    activity.push("Uncommitted work or submodules");
  if (
    nested(tree.path, scan.allPaths) ||
    nested(tree.path, scan.config.protectedPaths)
  )
    activity.push("Worktree contains a nested checkout or protected path");
  const generated = facts.generated.map((path) =>
    generatedEntry(tree, path, project, scan, assessment),
  );
  if (!whole.length) {
    const unsafe = generated.find((item) => item.decision === "hold");
    if (unsafe) whole.push(...unsafe.reasons);
  }
  const checkout = entry(
    tree.path,
    project,
    "worktree",
    whole,
    facts.lastActivity,
    whole.length ? null : allocatedBytes(tree.path, scan.run),
    `Idle at least ${scan.config.worktreeDays} days, clean checkout, HEAD reachable on the configured ref`,
  );
  checkout.activityKind = observed.automated
    ? "automated"
    : "human-or-unattributed";
  return [
    bindCheckout(
      checkout,
      tree,
      facts.gitDirectory,
      fingerprint,
      scan.run,
      scan.config.worktreeDays,
      scan.now,
    ),
    ...generated,
  ];
}

export function inventoryWorktrees(
  config: Config,
  run: Command,
  now: number,
  open: Set<string> | null,
  activity: Activity[] | null,
  only?: ReadonlySet<string>,
): Inventory {
  const result: Inventory = { entries: [], issues: [] };
  const groups = config.repositories.flatMap((repo) => {
    try {
      if (
        !canonicalDir(repo.path) ||
        config.protectedPaths.some((path) => beneath(repo.path, path))
      ) {
        throw new Error("Path is protected or noncanonical");
      }
      return [{ repo, trees: worktrees(run, repo.path) }];
    } catch {
      result.issues.push(`Git inventory unavailable for ${repo.path}`);
      return [];
    }
  });
  const scan = {
    config,
    run,
    now,
    open,
    activity,
    allPaths: groups.flatMap(({ trees }) => trees.map((tree) => tree.path)),
  };
  for (const { repo, trees } of groups) {
    for (const tree of trees) {
      if (only && !only.has(tree.path)) continue;
      try {
        result.entries.push(...inspect(tree, repo, scan));
      } catch {
        result.issues.push(
          `Git status or activity unavailable for ${tree.path}`,
        );
        result.entries.push(
          entry(tree.path, repo, "worktree", ["Inspection incomplete"], null),
        );
      }
    }
  }
  return result;
}
