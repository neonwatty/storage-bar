import { lstatSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { type Repository } from "./config.js";
import {
  commonGitDir,
  git,
  requireCheckoutRoot,
  type Worktree,
} from "./git-inventory.js";
import { identity, inspectFiles } from "./identity.js";
import { atLeastDaysOld, type Entry, decision, iso } from "./model.js";
import { type Command, modifiedAt } from "./system.js";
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
  days: number,
  now: number,
): Entry {
  if (!row.project || !head || !fingerprint) return row;
  try {
    const shared = commonGitDir(run, row.project);
    if (
      dirname(gitDirectory) !== join(shared, "worktrees") ||
      commonGitDir(run, row.target) !== shared
    )
      throw new Error("Unverified linked checkout");
    const registration = registrationEvidence(gitDirectory, row.target);
    const last = Math.max(Date.parse(row.lastActivityAt!), registration.latest);
    row.lastActivityAt = iso(last);
    if (row.decision !== "candidate") return row;
    if (!atLeastDaysOld(last, days, now))
      return {
        ...row,
        decision: "hold",
        reasons: [`Worktree idle for fewer than ${days} days`],
        estimatedBytes: null,
      };
    row.worktreeIdentity = {
      head,
      branch: branch ?? "detached",
      registrationId: registration.id,
      rootId: identity(row.target),
      projectId: projectIdentity(run, row.project),
      fingerprint,
    };
    return row;
  } catch {
    return {
      ...row,
      decision: "hold",
      reasons: [
        ...(row.decision === "hold" ? row.reasons : []),
        "Git registration evidence incomplete",
      ],
      estimatedBytes: null,
    };
  }
}

export function projectIdentity(run: Command, directory: string): string {
  return `${identity(directory)}/${identity(commonGitDir(run, directory))}`;
}

function pointer(file: string) {
  const stat = lstatSync(file, { bigint: true });
  if (!stat.isFile() || stat.nlink !== 1n || stat.size > 8192n)
    throw new Error("Invalid Git pointer");
  return { stat, text: readFileSync(file, "utf8").replace(/\n$/, "") };
}

function registrationPointers(
  directory: string,
  root: string,
  registered = root,
) {
  const marker = pointer(join(root, ".git"));
  const link = join(directory, "gitdir");
  const back = pointer(link);
  if (
    !marker.text.startsWith("gitdir: ") ||
    resolve(registered, marker.text.slice(8)) !== directory ||
    resolve(directory, back.text) !== join(registered, ".git") ||
    resolve(directory, pointer(join(directory, "commondir")).text) !==
      dirname(dirname(directory)) ||
    !lstatSync(join(directory, "HEAD")).isFile()
  )
    throw new Error("Unverified linked checkout");
  return { marker, link, back };
}

// A stale Git listing can point to another checkout of the same repository.
// Verify both pointers before reading status or considering generated outputs.
export function linkedCheckoutHold(
  run: Command,
  project: string,
  tree: Worktree,
) {
  const root = tree.path;
  const shared = commonGitDir(run, project);
  const marker = pointer(join(root, ".git"));
  const directory = resolve(root, marker.text.slice(8));
  if (
    !marker.text.startsWith("gitdir: ") ||
    dirname(directory) !== join(shared, "worktrees")
  )
    throw new Error("Checkout does not belong to this repository");
  registrationPointers(directory, root);
  requireCheckoutRoot(run, root);
  const head = git(run, root, "rev-parse", "--verify", "HEAD");
  if (
    head.status !== 0 ||
    head.output.replace(/\n$/, "") !== tree.head ||
    commonGitDir(run, root) !== shared
  )
    throw new Error("Linked checkout changed during discovery");
  // An absent index holds this checkout. It does not invalidate other
  // registrations or require a status command in an incomplete checkout.
  if (!hasIndex(directory)) return "Git registration evidence incomplete";
}

function hasIndex(directory: string) {
  return lstatSync(join(directory, "index"), {
    throwIfNoEntry: false,
  })?.isFile();
}

// Keep stable metadata separate from the two pointers Git updates on a move.
// Validate both directions even while the data is parked off its registered path.
export function registrationEvidence(
  directory: string,
  root: string,
  registered = root,
) {
  const { marker, link, back } = registrationPointers(
    directory,
    root,
    registered,
  );
  if (!hasIndex(directory)) throw new Error("Unverified linked checkout");
  const files = inspectFiles(directory, false, directory, link);
  const stable = [
    identity(directory),
    marker.stat.dev,
    marker.stat.ino,
    back.stat.dev,
    back.stat.ino,
    files.fingerprint,
  ].join("/");
  const admin = lstatSync(directory, { bigint: true });
  const checkout = lstatSync(root, { bigint: true });
  const adminTimes = [admin.mtimeNs, admin.ctimeNs].join("/");
  const rootMtime = checkout.mtimeNs;
  const pointers = [marker.stat, back.stat].map((stat) => ({
    changed: stat.ctimeNs,
    modified: modifiedAt(stat),
  }));
  const id = [
    stable,
    adminTimes,
    rootMtime,
    checkout.ctimeNs,
    ...pointers.map((p) => p.changed),
  ].join("/");
  const latest = Math.max(
    files.latest,
    modifiedAt(checkout),
    modifiedAt(marker.stat),
    modifiedAt(admin),
  );
  return {
    id,
    latest,
    stable,
    adminTimes,
    rootMtime,
    rootCtime: checkout.ctimeNs,
    rootMode: checkout.mode,
    pointers,
  };
}
