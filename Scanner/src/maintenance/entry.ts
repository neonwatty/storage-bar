import { type Repository } from "./config.js";
import { commonGitDir } from "./git-inventory.js";
import { identity } from "./identity.js";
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
  head: string | null,
  fingerprint: string,
  run: Command,
): Entry {
  if (row.decision === "candidate" && row.project && head && fingerprint)
    row.worktreeIdentity = {
      head,
      rootId: identity(row.target),
      projectId: projectIdentity(run, row.project),
      fingerprint,
    };
  return row;
}

export function projectIdentity(run: Command, directory: string): string {
  return `${identity(directory)}/${identity(commonGitDir(run, directory))}`;
}
