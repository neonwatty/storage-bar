import { createHash } from "node:crypto";
import {
  closeSync,
  constants,
  fstatSync,
  lstatSync,
  openSync,
  readFileSync,
  readdirSync,
  realpathSync,
} from "node:fs";
import { basename, dirname, join, relative } from "node:path";
import { isDeepStrictEqual } from "node:util";
import { npmArchive } from "./npm-tar.js";
import { object } from "./config.js";
import { git, type Worktree } from "./git-inventory.js";
import { beneath, canonicalDir, type Command } from "./system.js";

function requireInput(valid: unknown): asserts valid {
  if (!valid) throw new Error("Unverified dependency inputs");
}

function readInput(path: string) {
  requireInput(lstatSync(path).isFile() && realpathSync(path) === path);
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
  ".npmrc",
  "binding.gyp",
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

// Deliberately narrow offline subset. Only direct, unscoped dependencies
// supplied as tracked tarballs in this project can be proven rebuildable.
function directDependencies(manifest: Record<string, unknown>) {
  const { name, version, dependencies } = manifest;
  requireInput(typeof name === "string" && name.length > 0);
  requireInput(typeof version === "string" && /^\d+\.\d+\.\d+$/.test(version));
  const supported = [
    "name",
    "version",
    "private",
    "type",
    "description",
    "dependencies",
  ];
  requireInput(Object.keys(manifest).every((key) => supported.includes(key)));
  const entries = Object.entries(object(dependencies));
  requireInput(entries.length > 0 && entries.length <= 16);
  return entries;
}

// Check the inventory in both directions, including empty directories. All
// paths originate in the strict archive reader, never from the install.
function comparePackage(path: string, files: Map<string, Buffer>) {
  const expected = new Map<string, Set<string>>();
  for (const [name, data] of files) {
    const file = join(path, name);
    requireInput(readInput(file).equals(data));
    for (let child = file; child !== path; child = dirname(child)) {
      const dir = dirname(child);
      const names = expected.get(dir) ?? new Set<string>();
      names.add(basename(child));
      expected.set(dir, names);
    }
  }
  for (const [dir, names] of expected) {
    requireInput(canonicalDir(dir));
    requireInput(isDeepStrictEqual(readdirSync(dir).sort(), [...names].sort()));
  }
}

function verifyPackage(
  run: Command,
  root: string,
  path: string,
  name: string,
  spec: unknown,
  pin: Record<string, unknown>,
) {
  requireInput(/^[a-z0-9][a-z0-9._-]*$/.test(name) && name !== "node_modules");
  requireInput(
    typeof spec === "string" &&
      /^file:[a-zA-Z0-9_-][a-zA-Z0-9_.-]*\.tgz$/.test(spec),
  );
  const input = join(dirname(path), spec.slice(5));
  const bytes = tracked(run, root, input);
  const integrity =
    "sha512-" + createHash("sha512").update(bytes).digest("base64");
  const { version } = pin;
  requireInput(typeof version === "string" && /^\d+\.\d+\.\d+$/.test(version));
  requireInput(isDeepStrictEqual(pin, { version, resolved: spec, integrity }));
  const files = npmArchive(bytes);
  const pkg = json(files.get("package.json")!);
  requireInput(pkg.name === name && pkg.version === version);
  const supported = [
    "name",
    "version",
    "private",
    "main",
    "description",
    "type",
    "files",
  ];
  requireInput(Object.keys(pkg).every((key) => supported.includes(key)));
  const location = join(path, name);
  requireInput(canonicalDir(location));
  comparePackage(location, files);
}

function verifyInstall(run: Command, root: string, path: string) {
  const project = dirname(path);
  standalone(root, project);
  const manifest = json(tracked(run, root, join(project, "package.json")));
  const lock = json(tracked(run, root, join(project, "package-lock.json")));
  const entries = directDependencies(manifest);
  const { name, version, dependencies } = manifest;
  const { "": source, ...pins } = object(lock.packages);
  const metadata = { name, version, lockfileVersion: 3, requires: true };
  requireInput(
    isDeepStrictEqual(lock, { ...metadata, packages: lock.packages }),
  );
  requireInput(isDeepStrictEqual(source, { name, version, dependencies }));
  requireInput(Object.keys(pins).length === entries.length);
  const names = entries.map(([key]) => key);
  requireInput(canonicalDir(path));
  requireInput(
    isDeepStrictEqual(
      readdirSync(path).sort(),
      [".package-lock.json", ...names].sort(),
    ),
  );
  // Reject unaccounted-for bytes even in the generated hidden lock.
  const marker = readInput(join(path, ".package-lock.json"));
  const expected =
    JSON.stringify({ ...metadata, packages: pins }, null, 2) + "\n";
  requireInput(marker.equals(Buffer.from(expected)));
  for (const [key, spec] of entries) {
    const pin = object(pins["node_modules/" + key]);
    verifyPackage(run, root, path, key, spec, pin);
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
    verifyInstall(run, root, path);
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
