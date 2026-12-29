import { Buffer } from "node:buffer";
import { lstatSync, readdirSync, realpathSync } from "node:fs";
import { basename, dirname, join } from "node:path";
import process from "node:process";
import { createInterface } from "node:readline";
import { object, resolveConfig } from "./config.js";
import { report } from "./report.js";

function requireValid(condition: unknown): asserts condition {
  if (!condition) throw new Error("Routine scan unavailable");
}

function verify(inventory: string) {
  const state = lstatSync(inventory, { bigint: true });
  requireValid(
    process.ppid > 1 &&
      process.argv[2] === String(process.ppid) &&
      realpathSync(inventory) === inventory &&
      state.isDirectory() &&
      Number(state.uid) === process.geteuid?.() &&
      (state.mode & 0o7777n) === 0o700n &&
      !readdirSync(inventory).length,
  );
  return [state.dev, state.ino, state.ctimeNs].join(":");
}

function destination() {
  const inventory = process.env.HOME;
  requireValid(inventory && !inventory.includes("*"));
  const parent = dirname(inventory);
  const scanner = join(
    parent,
    "StorageBar.app/Contents/XPCServices/StorageBarRoutineWorker.xpc/Contents/Resources/Scanner",
  );
  const args = [
    "--permission",
    "--allow-fs-read=" + scanner,
    "--allow-fs-read=" + inventory,
  ];
  requireValid(
    /^StorageBarRoutine\.[a-f0-9]{32}$/.test(basename(parent)) &&
      inventory === join(parent, "Inventory") &&
      scanner === import.meta.dirname &&
      process.argv.length === 3 &&
      !process.env.NODE_OPTIONS &&
      process.execArgv.length === args.length &&
      args.every((arg, index) => process.execArgv[index] === arg) &&
      !process.permission.has("child") &&
      !process.permission.has("fs.write"),
  );
  return inventory;
}

function scan(line: string) {
  const { operation, requestID } = object(JSON.parse(line));
  requireValid(
    operation === "scan" &&
      typeof requestID === "string" &&
      /^[A-F0-9]{8}-(?:[A-F0-9]{4}-){3}[A-F0-9]{12}$/.test(requestID) &&
      line === JSON.stringify({ operation, requestID }),
  );
  const inventory = destination();
  const identity = verify(inventory);
  const config = resolveConfig(
    { repositories: [], orbStack: false, diskPath: inventory },
    "batches",
  );
  const plan = report(
    config,
    () => {
      throw new Error("Commands disabled");
    },
    Date.now(),
  );
  requireValid(
    plan.disk &&
      !plan.entries.length &&
      !plan.issues.length &&
      !plan.dockerHistory &&
      verify(inventory) === identity,
  );
  return {
    requestID,
    report: Buffer.from(JSON.stringify(plan)).toString("base64"),
  };
}

// A connection gets one read. No session token, claims or execution adapter.
try {
  for await (const line of createInterface({ input: process.stdin })) {
    process.stdout.write(JSON.stringify(scan(line)) + "\n");
    break;
  }
} catch {
  process.stdout.write('{"error":true}\n');
  process.exitCode = 1;
}
