import { modifiedAt } from "./system.js";

// Docker emits UTC RFC3339Nano with insignificant trailing zeroes omitted.
// Preserve the original value for comparison. With a millisecond scanner
// clock, the first eligible tick is the ceiling, never the truncated floor.
export function dockerTime(raw: unknown) {
  if (typeof raw !== "string") return null;
  const parts = /^(\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d)(?:\.(\d{1,9}))?Z$/.exec(raw);
  if (!parts || raw.startsWith("0001-")) return null;
  const whole = parts[1]!;
  const start = Date.parse(whole + "Z");
  if (
    !Number.isSafeInteger(start) ||
    start < 0 ||
    new Date(start).toISOString().slice(0, 19) !== whole
  )
    return null;
  const fraction = BigInt((parts[2] ?? "").padEnd(9, "0"));
  const ns = BigInt(start) * 1_000_000n + fraction;
  return {
    raw,
    milliseconds: Number(ns / 1_000_000n),
    firstTick: modifiedAt({ mtimeNs: ns }),
  };
}

// Running jobs use a user-provided label, which can omit seconds.
export function leaseExpiry(value: unknown): number | null {
  if (
    typeof value !== "string" ||
    !/^\d{4}-\d\d-\d\dT.*Z$/.test(value) ||
    value.startsWith("0001-")
  ) {
    return null;
  }
  const timestamp = Date.parse(value);
  return Number.isFinite(timestamp) ? timestamp : null;
}
