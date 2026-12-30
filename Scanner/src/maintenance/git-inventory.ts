import { lstatSync } from "node:fs";
import { isAbsolute, join, resolve } from "node:path";
import { beneath, type Command, modifiedAt } from "./system.js";

export interface Worktree {
  path: string;
  head: string | null;
  branch: string | null;
  main: boolean;
  guarded: boolean;
}

export interface Checkout {
  gitDirectory: string;
  generated: string[];
  changed: boolean;
  untracked: boolean;
  privateFiles: boolean;
  hasSubmodules: boolean;
  lastActivity: number | null;
  operationInProgress: boolean;
}

const generatedNames = new Set(["node_modules", ".next", ".next-local"]);

export function git(run: Command, path: string, ...args: string[]) {
  return run("git", ["-C", path, "-c", "core.fsmonitor=false", ...args]);
}

function checked(run: Command, path: string, ...args: string[]): string {
  const result = git(run, path, ...args);
  if (result.status !== 0) throw new Error("Git inventory unavailable");
  return result.output;
}

// rev-parse terminates a path with a single newline. Other whitespace
// belongs to the path and can distinguish two different registrations.
export function gitPath(run: Command, root: string, ...args: string[]) {
  return checked(run, root, "rev-parse", ...args).replace(/\n$/, "");
}

export function requireCheckoutRoot(run: Command, root: string) {
  if (gitPath(run, root, "--show-toplevel") !== root)
    throw new Error("Allowlisted path must be a repository root");
}

export function commonGitDir(run: Command, project: string): string {
  const directory = gitPath(
    run,
    project,
    "--path-format=absolute",
    "--git-common-dir",
  );
  if (!isAbsolute(directory))
    throw new Error("Git common directory unavailable");
  return directory;
}

export function worktrees(run: Command, project: string): Worktree[] {
  requireCheckoutRoot(run, project);
  const output = checked(run, project, "worktree", "list", "--porcelain", "-z");
  const records = output.split("\0\0").filter(Boolean);
  if (!records.length) throw new Error("Empty worktree inventory");
  return records.map((record, index) => {
    const [first, ...rest] = record.split("\0");
    if (!first?.startsWith("worktree "))
      throw new Error("Unknown Git worktree");
    const path = first.slice(9);
    if (!isAbsolute(path)) throw new Error("Invalid Git worktree path");
    return {
      path,
      head: rest.find((line) => line.startsWith("HEAD "))?.slice(5) ?? null,
      branch: rest.find((line) => line.startsWith("branch "))?.slice(7) ?? null,
      main: index === 0,
      guarded: rest.some((line) => /^(locked|prunable)( |$)/.test(line)),
    };
  });
}

type Status = {
  trackedChanges: boolean;
  untracked: string[];
  ignored: string[];
};

function status(output: string): Status {
  const result: Status = { trackedChanges: false, untracked: [], ignored: [] };
  const rows = output.split("\0").filter(Boolean);
  for (let i = 0; i < rows.length; i++) {
    const row = rows[i]!;
    if (row.length < 4 || row[2] !== " ") throw new Error("Invalid Git status");
    const flags = row.slice(0, 2);
    if (flags === "??") result.untracked.push(row.slice(3));
    else if (flags === "!!")
      result.ignored.push(row.slice(3).replace(/\/$/, ""));
    else {
      result.trackedChanges = true;
      if (/[RC]/.test(flags)) i++;
    }
  }
  return result;
}

function childPath(root: string, path: string): string {
  const full = resolve(root, path);
  if (isAbsolute(path) || full === root || !beneath(full, root)) {
    throw new Error("Git returned a path outside its worktree");
  }
  return full;
}

function maybeStat(path: string) {
  try {
    return lstatSync(path, { bigint: true });
  } catch (error) {
    const code = (error as NodeJS.ErrnoException).code;
    if (code === "ENOENT" || code === "ENOTDIR") return null;
    throw error;
  }
}

function recentTime(paths: string[]): number | null {
  let latest = 0;
  for (const path of paths) {
    const info = maybeStat(path);
    if (info) latest = Math.max(latest, modifiedAt(info));
  }
  return latest || null;
}

function trackedPaths(output: string): {
  paths: string[];
  submodules: boolean;
} {
  const rows = output.split("\0").filter(Boolean);
  const paths = rows.map((row) => {
    const tab = row.indexOf("\t");
    if (tab === -1) throw new Error("Invalid Git index inventory");
    return row.slice(tab + 1);
  });
  return { paths, submodules: rows.some((row) => row.startsWith("160000 ")) };
}

export function inspectCheckout(run: Command, root: string): Checkout {
  const gd = gitPath(run, root, "--absolute-git-dir");
  if (!isAbsolute(gd)) throw new Error("Git metadata path unavailable");
  const working = status(
    checked(
      run,
      root,
      "status",
      "--porcelain=v1",
      "-z",
      "--ignored=matching",
      "--untracked-files=all",
      "--ignore-submodules=none",
    ),
  );
  const tracked = trackedPaths(checked(run, root, "ls-files", "--stage", "-z"));
  const trackedSet = new Set(tracked.paths);
  const generated = working.ignored.filter((path) =>
    isGenerated(root, path, trackedSet),
  );
  const markers = generated.flatMap((path) =>
    ["", "BUILD_ID", ".package-lock.json", ".modules.yaml"].map((marker) =>
      join(childPath(root, path), marker),
    ),
  );
  const sources = [...tracked.paths, ...working.untracked].map((path) =>
    childPath(root, path),
  );
  return {
    gitDirectory: gd,
    generated: generated.map((path) => childPath(root, path)),
    changed: working.trackedChanges,
    untracked: working.untracked.length > 0,
    privateFiles: Boolean(
      working.untracked.length || working.ignored.length !== generated.length,
    ),
    hasSubmodules: tracked.submodules,
    lastActivity: recentTime([
      root,
      ...sources,
      ...markers,
      ...["HEAD", "index", "logs/HEAD", "config.worktree"].map((part) =>
        join(gd, part),
      ),
    ]),
    operationInProgress: [
      "index.lock",
      "HEAD.lock",
      "MERGE_HEAD",
      "CHERRY_PICK_HEAD",
      "REVERT_HEAD",
      "rebase-merge",
      "rebase-apply",
      "sequencer",
      "BISECT_LOG",
    ].some((file) => maybeStat(join(gd, file)) !== null),
  };
}

function isGenerated(
  root: string,
  path: string,
  tracked: Set<string>,
): boolean {
  const parts = path.split("/");
  const base = parts.pop() ?? "";
  if (
    !generatedNames.has(base) ||
    parts.some((part) => part === ".worktrees" || generatedNames.has(part))
  ) {
    return false;
  }
  const location = childPath(root, path);
  return (
    maybeStat(location)?.isDirectory() === true &&
    ![...tracked].some((file) => file === path || file.startsWith(`${path}/`))
  );
}

export function published(
  run: Command,
  project: string,
  head: string | null,
  ref: string | null,
): boolean {
  if (!head || !/^[0-9a-f]{40,64}$/.test(head) || !ref) return false;
  return (
    git(run, project, "merge-base", "--is-ancestor", head, ref).status === 0
  );
}

export function branchAt(
  run: Command,
  project: string,
  branch: string,
  head: string,
) {
  if (!branch.startsWith("refs/heads/")) return false;
  const ref = git(run, project, "show-ref", "--verify", "--hash", branch);
  return ref.status === 0 && ref.output.trim() === head;
}
