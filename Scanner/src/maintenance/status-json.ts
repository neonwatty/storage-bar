import { object } from "./config.js";

export const uuid = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;

export function check(condition: unknown): asserts condition {
  if (!condition) throw new Error("Invalid status snapshot");
}

export function text(value: unknown): string {
  check(
    typeof value === "string" && value.trim() && !/[\p{Cc}\p{Cs}]/u.test(value),
  );
  return value;
}

export function unique(seen: Set<string>, key: string) {
  check(!seen.has(key));
  seen.add(key);
}

export function fields(value: unknown, names: string[]) {
  const row = object(value);
  check(
    Object.keys(row).length === names.length &&
      names.every((name) => Object.hasOwn(row, name)),
  );
  return row;
}

// JSON.parse silently overwrites duplicate keys. Compare the number of
// key tokens in the input with the surviving properties before trusting it.
export function parseJSON(source: string): unknown {
  let count = 0;
  const value: unknown = JSON.parse(source, function (key, item: unknown) {
    if (key && !Array.isArray(this)) count++;
    return item;
  });
  for (const [token] of source.matchAll(/"(?:[^"\\]|\\.)*"\s*:?/g)) {
    if (token.endsWith(":")) count--;
  }
  if (count !== 0) throw new Error("Duplicate fields in status");
  return value;
}
