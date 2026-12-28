import { randomUUID } from "node:crypto";
import { closeSync, writeSync } from "node:fs";
import { performance } from "node:perf_hooks";
import { acquireInventoryLock } from "./scan-lock.js";
import { lockedInventoryCommand, type Command } from "./system.js";

type ScanType = "manual" | "scheduled";
type Event = "requested" | "waiting" | "acquired" | "finished" | "failed";
type Outcome = "complete" | "incomplete" | "already-written";
type FailureReason =
  "lock-unavailable" | "inventory-unavailable" | "publication-failed";

export class ScanFailure extends Error {
  constructor(readonly reason: FailureReason) {
    super(reason);
  }
}

function scanRunId(scanType: ScanType): string {
  const requestId =
    scanType === "manual" ? process.env.STORAGEBAR_SCAN_RUN_ID : undefined;
  const uuid =
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  if (requestId && uuid.test(requestId)) return requestId.toLowerCase();
  return randomUUID();
}

export function runScan(
  scanType: ScanType,
  work: (run: Command) => { status: number; outcome: Outcome },
): number {
  const runId = scanRunId(scanType);
  const requested = performance.now();
  const emit = (
    event: Event,
    details: {
      waitMs?: number;
      scanMs?: number;
      outcome?: Outcome | FailureReason;
    } = {},
  ) => {
    try {
      writeSync(
        2,
        "storagebar-scan " +
          JSON.stringify({
            runId,
            timestamp: new Date().toISOString(),
            scanType,
            event,
            ...details,
          }) +
          "\n",
      );
    } catch {
      // A closed diagnostic stream must not prevent report publication.
    }
  };
  emit("requested");
  let fd: number;
  try {
    fd = acquireInventoryLock(() => emit("waiting"));
  } catch {
    emit("failed", {
      waitMs: Math.round(performance.now() - requested),
      outcome: "lock-unavailable",
    });
    throw new ScanFailure("lock-unavailable");
  }
  const acquired = performance.now();
  const waitMs = Math.round(acquired - requested);
  const elapsed = () => Math.round(performance.now() - acquired);
  emit("acquired", { waitMs });
  try {
    const result = work(lockedInventoryCommand(fd));
    emit("finished", { waitMs, scanMs: elapsed(), outcome: result.outcome });
    return result.status;
  } catch (error) {
    const failure =
      error instanceof ScanFailure
        ? error
        : new ScanFailure("inventory-unavailable");
    emit("failed", { waitMs, scanMs: elapsed(), outcome: failure.reason });
    throw failure;
  } finally {
    closeSync(fd);
  }
}
