import { createHash } from "node:crypto";
import {
  closeSync,
  constants,
  fstatSync,
  lstatSync,
  openSync,
  readFileSync,
  realpathSync,
} from "node:fs";
import { basename, dirname, join, relative, resolve } from "node:path";
import { isDeepStrictEqual } from "node:util";
import { object } from "./config.js";
import { git, type Worktree } from "./git-inventory.js";
import { beneath, canonicalDir, type Command } from "./system.js";

function requireInput(valid: unknown): asserts valid {
  if (!valid) throw new Error("Unverified dependency inputs");
}

function readInput(path: string) {
  requireInput(realpathSync(path) === path);
  const file = openSync(
    path,
    constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK,
  );
  try {
    const info = fstatSync(file, { bigint: true });
    requireInput(
      info.isFile() && info.nlink === 1n && info.size <= 16_777_216n,
    );
    const data = readFileSync(file);
    const current = lstatSync(path, { bigint: true });
    requireInput(
      current.dev === info.dev &&
        current.ino === info.ino &&
        current.ctimeNs === info.ctimeNs,
    );
    return data;
  } finally {
    closeSync(file);
  }
}

// Check the actual bytes against HEAD and the index even for assume-unchanged
// files. Never run a package manager, install script or Git content filter.
function tracked(run: Command, root: string, path: string) {
  requireInput(beneath(path, root));
  const name = relative(root, path);
  const literal = ":(literal)" + name;
  const index = git(run, root, "ls-files", "--stage", "-z", "--", literal);
  const head = git(run, root, "ls-tree", "-z", "HEAD", "--", literal);
  const match = /^(100644|100755) ([a-f0-9]{40}|[a-f0-9]{64}) 0\t/.exec(
    index.output,
  );
  requireInput(index.status === 0 && head.status === 0 && match);
  const [, mode, hash] = match;
  requireInput(index.output === match[0] + name + "\0");
  requireInput(head.output === mode + " blob " + hash + "\t" + name + "\0");
  const data = readInput(path);
  const actual = createHash(hash!.length === 40 ? "sha1" : "sha256")
    .update("blob " + data.length + "\0")
    .update(data)
    .digest("hex");
  requireInput(hash === actual);
  return data;
}

const otherManagers = [
  "bun.lock",
  "bun.lockb",
  "yarn.lock",
  "pnpm-lock.yaml",
  "pnpm-workspace.yaml",
  "npm-shrinkwrap.json",
];

function standalone(root: string, project: string) {
  requireInput(beneath(project, root) && canonicalDir(project));
  for (let dir = project; ; dir = dirname(dir)) {
    const names =
      dir === project
        ? otherManagers
        : [...otherManagers, "package.json", "package-lock.json"];
    for (const name of names) {
      requireInput(!lstatSync(join(dir, name), { throwIfNoEntry: false }));
    }
    if (dir === root) break;
    requireInput(dirname(dir) !== dir);
  }
}

function json(data: Buffer) {
  return object(
    JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(data)),
  );
}

function matchesManifest(
  manifest: Record<string, unknown>,
  source: Record<string, unknown>,
  pins: Record<string, unknown>,
) {
  requireInput(typeof manifest.name === "string" && manifest.name.length > 0);
  requireInput(!("workspaces" in manifest) && !("workspaces" in source));
  if ("packageManager" in manifest) {
    requireInput(
      typeof manifest.packageManager === "string" &&
        /^npm@\d/.test(manifest.packageManager),
    );
  }
  requireInput(
    manifest.name === source.name && manifest.version === source.version,
  );
  let direct = 0;
  for (const field of [
    "dependencies",
    "devDependencies",
    "optionalDependencies",
    "peerDependencies",
  ]) {
    requireInput(isDeepStrictEqual(manifest[field], source[field]));
    if (manifest[field] === undefined) continue;
    for (const [name, spec] of Object.entries(object(manifest[field]))) {
      requireInput(typeof spec === "string" && spec.length > 0);
      if (field === "peerDependencies") continue;
      requireInput(Object.hasOwn(pins, "node_modules/" + name));
      direct++;
    }
  }
  requireInput(direct > 0);
}

function verifyPins(
  run: Command,
  root: string,
  project: string,
  pins: Record<string, unknown>,
) {
  for (const [key, value] of Object.entries(pins)) {
    if (key === "") continue;
    const { version, resolved, integrity, link } = object(value);
    requireInput(
      /^(?:node_modules\/(?:@[a-zA-Z0-9._-]+\/)?[a-zA-Z0-9_-][a-zA-Z0-9._-]*\/)*node_modules\/(?:@[a-zA-Z0-9._-]+\/)?[a-zA-Z0-9_-][a-zA-Z0-9._-]*$/.test(
        key,
      ) && !link,
    );
    requireInput(
      typeof version === "string" && version && typeof resolved === "string",
    );
    requireInput(
      typeof integrity === "string" &&
        /^sha512-[a-zA-Z0-9+/]{86}==$/.test(integrity),
    );
    if (resolved.startsWith("https://")) continue;
    // A local tarball must itself survive cleanup and match the lock.
    requireInput(/^file:[^%?#]+\.tgz$/.test(resolved));
    const input = resolve(project, resolved.slice(5));
    requireInput(
      beneath(input, project) &&
        !relative(project, input).split("/").includes("node_modules"),
    );
    const data = tracked(run, root, input);
    requireInput(
      "sha512-" + createHash("sha512").update(data).digest("base64") ===
        integrity,
    );
  }
}

function verifyInstall(path: string, pins: Record<string, unknown>) {
  const installed = json(readInput(join(path, ".package-lock.json")));
  requireInput(installed.lockfileVersion === 3);
  const entries = Object.entries(object(installed.packages));
  requireInput(entries.length > 0);
  for (const [key, value] of entries) {
    const pin = object(pins[key]);
    const actual = object(value);
    requireInput(key !== "" && Object.hasOwn(pins, key));
    const location = join(dirname(path), key);
    requireInput(beneath(location, path) && canonicalDir(location));
    const pkg = json(readInput(join(location, "package.json")));
    requireInput(
      pkg.version === pin.version &&
        !actual.link &&
        actual.version === pin.version &&
        actual.integrity === pin.integrity &&
        actual.resolved === pin.resolved,
    );
  }
}

export function dependencyHold(
  run: Command,
  { path: root, head }: Pick<Worktree, "path" | "head">,
  path: string,
): string | null {
  if (basename(path) !== "node_modules") return null;
  try {
    const commit = git(run, root, "rev-parse", "HEAD");
    const indexed = git(
      run,
      root,
      "ls-files",
      "-z",
      "--",
      ":(icase,literal)" + relative(root, path),
    );
    requireInput(commit.status === 0 && commit.output.trim() === head);
    requireInput(indexed.status === 0 && !indexed.output);
    requireInput(git(run, root, "check-ignore", "-q", "--", path).status === 0);
    const project = dirname(path);
    standalone(root, project);
    const manifest = json(tracked(run, root, join(project, "package.json")));
    const lock = json(tracked(run, root, join(project, "package-lock.json")));
    requireInput(lock.lockfileVersion === 2 || lock.lockfileVersion === 3);
    const pins = object(lock.packages);
    matchesManifest(manifest, object(pins[""]), pins);
    verifyPins(run, root, project, pins);
    verifyInstall(path, pins);
    return null;
  } catch {
    return "Cannot verify a standalone npm install and its tracked rebuild inputs";
  }
}

// A committed node_modules tree is not generated output and therefore has no
// generated row to propagate a hold to its enclosing checkout.
export function trackedDependencies(run: Command, root: string): boolean {
  const files = git(
    run,
    root,
    "ls-files",
    "-z",
    "--",
    ":(icase,glob)**/node_modules",
    ":(icase,glob)**/node_modules/**",
  );
  return files.status !== 0 || !!files.output;
}
