import { registrationEvidence } from "./entry.js";
import { commonGitDir, git, type Worktree } from "./git-inventory.js";
import { identity } from "./identity.js";
import type { Command } from "./system.js";

// A porcelain row can outlive a broken or redirected .git pointer. Read
// through each survivor and verify its reciprocal registration independently.
export function survivor(run: Command, tree: Worktree, shared: string) {
  const { path } = tree;
  const root = git(run, path, "rev-parse", "--show-toplevel");
  const head = git(run, path, "rev-parse", "HEAD");
  const admin = git(run, path, "rev-parse", "--absolute-git-dir");
  if (
    root.status !== 0 ||
    root.output.trim() !== path ||
    head.status !== 0 ||
    head.output.trim() !== tree.head ||
    admin.status !== 0 ||
    commonGitDir(run, path) !== shared
  )
    throw new Error("Surviving checkout could not be verified");
  const directory = admin.output.trim();
  const registration = tree.main
    ? identity(directory)
    : registrationEvidence(directory, path).id;
  return { ...tree, rootId: identity(path), registration };
}
