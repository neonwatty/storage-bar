import { createHash } from "node:crypto";
import {
  mkdirSync,
  readFileSync,
  renameSync,
  symlinkSync,
  unlinkSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";
import { gunzipSync, gzipSync } from "node:zlib";

function edit(root, file, change) {
  const path = join(root, file);
  const data = JSON.parse(readFileSync(path, "utf8"));
  change(data);
  writeFileSync(path, JSON.stringify(data, null, 2) + "\n");
}

function changeSpec(f, spec) {
  edit(f.path, "package.json", (pkg) => (pkg.dependencies.example = spec));
  edit(
    f.path,
    "package-lock.json",
    (lock) => (lock.packages[""].dependencies.example = spec),
  );
}

function changePins(f, change) {
  for (const name of ["package-lock.json", "node_modules/.package-lock.json"]) {
    edit(f.path, name, (lock) => change(lock.packages["node_modules/example"]));
  }
}

// Tamper with a real archive while keeping both lockfiles and the header
// checksum consistent. Qualification must still reject unsupported entries.
function changeArchive(f, change) {
  const path = join(f.path, "example-1.0.0.tgz");
  const tar = gunzipSync(readFileSync(path));
  const header = tar.subarray(0, 512);
  change(header, tar);
  header.fill(32, 148, 156);
  const sum = header.reduce((a, b) => a + b, 0);
  header.write(sum.toString(8).padStart(6, "0") + " \0", 148);
  const bytes = gzipSync(tar);
  writeFileSync(path, bytes);
  const integrity =
    "sha512-" + createHash("sha512").update(bytes).digest("base64");
  changePins(f, (pin) => (pin.integrity = integrity));
}

export const missing = {
  "a symlink archive record"(f) {
    changeArchive(f, (header) => header.write("2", 156));
  },
  "a parent traversal archive record"(f) {
    changeArchive(f, (header) =>
      header.fill(0, 0, 100).write("package/../private"),
    );
  },
  "an inconsistent archive payload"(f) {
    changeArchive(f, (_, tar) => (tar[512] ^= 1));
  },
  "private data in node_modules"(f) {
    writeFileSync(join(f.target, "notes.txt"), "private");
  },
  "an unlisted package"(f) {
    mkdirSync(join(f.target, "another"));
    writeFileSync(join(f.target, "another/package.json"), "{}");
  },
  "empty extra directory within a package"(f) {
    mkdirSync(join(f.target, "example/cache/empty"));
  },
  "private data within a package"(f) {
    writeFileSync(join(f.target, "example/notes.txt"), "private");
  },
  "an edited nested module file"(f) {
    writeFileSync(
      join(f.target, "example/cache/build.js"),
      "module.exports = 41",
    );
  },
  "a symlink replacing a nested file with identical bytes"(f) {
    const path = join(f.target, "example/generated");
    const saved = join(f.env.HOME, "saved");
    renameSync(path, saved);
    symlinkSync(saved, path);
  },
  "a changed installed name"(f) {
    edit(f.target, "example/package.json", (pkg) => (pkg.name = "changed"));
  },
  "an absent direct pin"(f) {
    edit(
      f.path,
      "package-lock.json",
      (lock) => delete lock.packages["node_modules/example"],
    );
  },
  "a changed tarball with stale integrity"(f) {
    writeFileSync(join(f.path, "example-1.0.0.tgz"), "invalid");
  },
  "a spec swapped to another tracked tarball"(f) {
    const spec = "file:other.tgz";
    writeFileSync(
      join(f.path, "other.tgz"),
      readFileSync(join(f.path, "example-1.0.0.tgz")),
    );
    changeSpec(f, spec);
  },
  "a registry pin without a tracked tarball"(f) {
    changeSpec(f, "1.0.0");
    changePins(
      f,
      (pin) => (pin.resolved = "https://registry.invalid/example.tgz"),
    );
  },
  "a pin and marker naming a different package version"(f) {
    changePins(f, (pin) => (pin.version = "2.0.0"));
  },
  "no tracked lockfile"(f) {
    unlinkSync(join(f.path, "package-lock.json"));
  },
  "a conflicting package manager"(f) {
    writeFileSync(join(f.path, "pnpm-lock.yaml"), "fixture");
  },
  "an ambiguous workspace"(f) {
    edit(f.path, "package.json", (pkg) => (pkg.workspaces = ["packages/*"]));
  },
  "a mismatched lockfile"(f) {
    edit(
      f.path,
      "package-lock.json",
      (lock) => (lock.packages[""].dependencies.example = "1.0.1"),
    );
  },
  "a missing npm install marker"(f) {
    unlinkSync(join(f.target, ".package-lock.json"));
  },
  "a stale lock with a missing package"(f) {
    renameSync(join(f.target, "example"), join(f.env.HOME, "saved"));
  },
  "a linked dependency"(f) {
    const saved = join(f.env.HOME, "saved");
    renameSync(join(f.target, "example"), saved);
    symlinkSync(saved, join(f.target, "example"));
  },
  "a different installed version"(f) {
    writeFileSync(
      join(f.target, "example/package.json"),
      JSON.stringify({ name: "example", version: "2.0.0" }),
    );
  },
  "an unrelated install marker"(f) {
    edit(
      f.target,
      ".package-lock.json",
      (lock) => (lock.packages["node_modules/example"].version = "2.0.0"),
    );
  },
  "a symlink in place of the manifest"(f) {
    renameSync(join(f.path, "package.json"), join(f.path, "saved.json"));
    symlinkSync("saved.json", join(f.path, "package.json"));
  },
};
