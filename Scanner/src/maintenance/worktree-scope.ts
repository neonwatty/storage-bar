import type { Config, Repository } from "./config.js";
import { worktrees, type Worktree } from "./git-inventory.js";
import { beneath, canonicalDir, type Command } from "./system.js";

export function scopeHold(tree: Worktree, project: Repository, config: Config) {
  const { path } = tree;
  if (tree.main) return "Primary worktree";
  if (project.excludedWorktrees?.includes(path)) return "Excluded worktree";
  switch (project.worktreeMode ?? "folders") {
    case "selected":
      if (!project.selectedWorktrees?.includes(path))
        return "Worktree not selected";
      break;
    case "folders":
      if (!project.worktreeRoots.some((root) => beneath(path, root)))
        return "Outside allowed worktree roots";
      break;
    case "all":
      break;
  }
  if (config.protectedPaths.some((root) => beneath(path, root)))
    return "Protected path";
  if (tree.guarded) return "Git marks the worktree locked or prunable";
  // Git lists an unborn branch with an all-zero object ID until its first commit.
  if (tree.branch && tree.head && /^(?:0{40}|0{64})$/.test(tree.head))
    return "Branch has no commits";
}

// Keep every registration for nested-checkout checks. Only the included
// checkouts need chat activity, including those beyond the old folder list.
export function discoverWorktrees(config: Config, run: Command) {
  const issues: string[] = [];
  const groups = config.repositories.flatMap((repo) => {
    try {
      if (
        !canonicalDir(repo.path) ||
        config.protectedPaths.some((path) => beneath(repo.path, path))
      ) {
        throw new Error("Path is protected or noncanonical");
      }
      const trees = worktrees(run, repo.path);
      if (
        trees[0]?.path !== repo.path ||
        new Set(trees.map((tree) => tree.path)).size !== trees.length
      )
        throw new Error(
          "Expected a primary checkout with unique registrations",
        );
      return [{ repo, trees }];
    } catch {
      issues.push(`Git inventory unavailable for ${repo.path}`);
      return [];
    }
  });
  const activityRoots = groups.flatMap(({ repo, trees }) =>
    trees
      .filter((tree) => !scopeHold(tree, repo, config))
      .map((tree) => tree.path),
  );
  return { groups, issues, activityRoots };
}
