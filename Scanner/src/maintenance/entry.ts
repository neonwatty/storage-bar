import { lstatSync } from "node:fs";
import { dirname, join } from "node:path";
import { type Repository } from "./config.js";
import { commonGitDir, type Worktree } from "./git-inventory.js";
import { identity, inspectFiles } from "./identity.js";
import { type Entry, decision, iso } from "./model.js";
import type { Command } from "./system.js";
export function entry(
  target: string,
  project: Repository,
  resource: Entry["resource"],
  reasons: string[],
  last: number | null,
  estimate: number | null = null,
  eligible = "",
): Entry {
  return {
    target,
    project: project.path,
    resource,
    action: "remove",
    decision: decision(reasons),
    reasons: reasons.length ? reasons : [eligible],
    lastActivityAt: iso(last),
    estimatedBytes: estimate,
  };
}

export function bindCheckout(
  row: Entry,
  { head, branch }: Worktree,
  gitDirectory: string,
  fingerprint: string,
  run: Command,
): Entry {
  if (row.decision === "candidate" && row.project && head && fingerprint)
    row.worktreeIdentity = {
      head,
      branch: branch ?? "detached",
      registrationId: registrationIdentity(
        run,
        row.project,
        row.target,
        gitDirectory,
      ),
      rootId: identity(row.target),
      projectId: projectIdentity(run, row.project),
      fingerprint,
    };
  return row;
}

export function projectIdentity(run: Command, directory: string): string {
  return `${identity(directory)}/${identity(commonGitDir(run, directory))}`;
}

// The linked checkout and the shared repository have separate Git identities.
// Re-registering the same path and commit must retire the reviewed proof.
export function registrationIdentity(
  run: Command,
  project: string,
  target: string,
  directory: string,
) {
  const shared = commonGitDir(run, project);
  const marker = lstatSync(join(target, ".git"), { bigint: true });
  if (
    !marker.isFile() ||
    dirname(directory) !== join(shared, "worktrees") ||
    commonGitDir(run, target) !== shared
  )
    throw new Error("Unverified linked checkout");
  return [
    identity(directory),
    marker.dev,
    marker.ino,
    marker.ctimeNs,
    inspectFiles(directory, false).fingerprint,
  ].join("/");
}
