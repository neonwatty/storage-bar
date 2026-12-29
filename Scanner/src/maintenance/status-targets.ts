import { basename, resolve } from "node:path";
import { object } from "./config.js";
import { check, fields, text, unique } from "./status-json.js";

export type Version = 1 | 2 | 3 | 4;

const imageID = /^sha256:[a-f0-9]{64}$/;
const repository =
  /^(?:[a-z0-9]+(?:[.-][a-z0-9]+)*(?::[0-9]+)?\/)?[a-z0-9]+(?:(?:[._/]|__|-+)[a-z0-9]+)*$/;
const tag = /^[a-zA-Z0-9_][a-zA-Z0-9_.-]{0,127}$/;

function referenceList(
  value: unknown,
  separator: string,
  suffix: RegExp,
  seen: Set<string>,
) {
  check(Array.isArray(value));
  return value.map((name) => {
    const ref = text(name);
    const split = ref.lastIndexOf(separator);
    check(split > 0 && repository.test(ref.slice(0, split)));
    check(suffix.test(ref.slice(split + 1)));
    unique(seen, ref);
    return ref;
  });
}

function references(row: Record<string, unknown>, seen: Set<string>) {
  const tags = referenceList(row.tags, ":", tag, seen);
  const digests = referenceList(row.digests, "@", imageID, seen);
  check(tags.length > 0);
  return { tags, digests };
}

export function targets<T>(
  version: Version,
  rows: unknown,
  seen: Set<string>,
  names: string[],
  parse: (row: Record<string, unknown>) => T,
  held = false,
) {
  check(Array.isArray(rows));
  // One image owns each reference within a scan. Older receipts are separate.
  const imageReferences = new Set<string>();
  return rows.map((value) => {
    const resource = object(value).resource;
    const worktree = version >= 2 && resource === "worktree";
    const container = version >= 3 && resource === "container";
    const image = version === 4 && resource === "image";
    const typed = worktree || container || image;
    const includeReferences = image && !held;
    const keys = ["target", ...names];
    if (typed) keys.push("resource");
    if (includeReferences) keys.push("tags", "digests");
    const row = fields(value, keys);
    const target = held ? row.target : text(row.target);
    // Keep exact Held paths as escaped JSON data. They carry no authority.
    check(typeof target === "string" && !/[\0\p{Cs}]/u.test(target));
    if (image) check(imageID.test(target));
    else if (container) check(/^[a-f0-9]{64}$/.test(target));
    else
      check(
        resolve(target) === target &&
          (worktree
            ? target !== "/"
            : [".next", ".next-local", "node_modules"].includes(
                basename(target),
              )),
      );
    unique(seen, target);
    return {
      ...(typed ? { resource } : {}),
      ...(includeReferences ? references(row, imageReferences) : {}),
      target,
      ...parse(row),
    };
  });
}

export function requiredVersion(rows: { resource?: unknown }[]): Version {
  if (rows.some((row) => row.resource === "image")) return 4;
  if (rows.some((row) => row.resource === "container")) return 3;
  return rows.some((row) => row.resource === "worktree") ? 2 : 1;
}
