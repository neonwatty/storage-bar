import { registrationEvidence } from "./entry.js";
import {
  commonGitDir,
  git,
  gitPath,
  requireCheckoutRoot,
  type Worktree,
} from "./git-inventory.js";
import { lstatSync } from "node:fs";
import { join } from "node:path";
import { identity, inspectFiles } from "./identity.js";
import type { Command } from "./system.js";

// A porcelain row can outlive a broken or redirected .git pointer. Read
// through each survivor and verify its reciprocal registration independently.
export function survivor(run: Command, tree: Worktree, shared: string) {
  const { path } = tree;
  requireCheckoutRoot(run, path);
  const head = git(run, path, "rev-parse", "HEAD");
  const directory = gitPath(run, path, "--absolute-git-dir");
  if (
    head.status !== 0 ||
    head.output.trim() !== tree.head ||
    commonGitDir(run, path) !== shared
  )
    throw new Error("Surviving checkout could not be verified");
  const registration = tree.main
    ? identity(directory)
    : registrationEvidence(directory, path).id;
  return { ...tree, rootId: identity(path), registration };
}

// Guard the bounded fixture repository across slow subprocesses. Compare on
// disk without another Git command, which could open another sampling window.
// This adapter only handles local, ordinary repositories created by the test.
export function fixtureState(project: string, survivors: Worktree[]) {
  const shared = join(project, ".git");
  const markers = survivors.map(({ path, main }) => {
    const marker = join(path, ".git");
    const info = lstatSync(marker, { bigint: true });
    const root = lstatSync(path, { bigint: true });
    if (main ? !info.isDirectory() : !info.isFile())
      throw new Error("Changed registration");
    return [
      identity(path),
      root.mtimeNs,
      root.ctimeNs,
      root.mode,
      info.dev,
      info.ino,
      info.birthtimeNs,
      info.ctimeNs,
      info.mtimeNs,
      info.size,
    ].join(":");
  });
  return JSON.stringify([
    markers,
    identity(shared),
    inspectFiles(shared, false).fingerprint,
  ]);
}
