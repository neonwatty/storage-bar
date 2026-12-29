import { Buffer } from "node:buffer";
import { createHash } from "node:crypto";
import {
  closeSync,
  constants,
  fstatSync,
  lstatSync,
  openSync,
  readSync,
  type BigIntStats,
} from "node:fs";
import { join } from "node:path";
import process from "node:process";
import { createCacheSession } from "./cache-session.js";
import { defaultConfigPath, object } from "./config.js";
import type { Entry } from "./model.js";
import { canonicalDir } from "./system.js";

function requirePilot(ok: unknown): asserts ok {
  if (!ok) throw new Error("Pilot unavailable");
}

function privateMode(info: BigIntStats, mode: bigint) {
  return (
    Number(info.uid) === process.geteuid?.() && (info.mode & 0o7777n) === mode
  );
}

function stillPresent(path: string, info: BigIntStats) {
  const current = lstatSync(path, { bigint: true });
  return (
    current.dev === info.dev &&
    current.ino === info.ino &&
    current.ctimeNs === info.ctimeNs
  );
}

function verifyFile(path: string, expected: string) {
  const bytes = Buffer.from(expected);
  const fd = openSync(
    path,
    constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK,
  );
  try {
    const info = fstatSync(fd, { bigint: true });
    requirePilot(
      info.isFile() &&
        info.nlink === 1n &&
        privateMode(info, 0o600n) &&
        info.size === BigInt(bytes.length),
    );
    const data = Buffer.alloc(bytes.length + 1);
    requirePilot(
      readSync(fd, data) === bytes.length &&
        data.subarray(0, bytes.length).equals(bytes) &&
        stillPresent(path, info),
    );
  } finally {
    closeSync(fd);
  }
}

function verify(
  directory: string,
  registration: string,
  owner: number,
  digest?: string,
) {
  requirePilot(owner > 1 && owner === process.ppid && canonicalDir(directory));
  const info = lstatSync(directory, { bigint: true });
  requirePilot(info.isDirectory() && privateMode(info, 0o700n));
  requirePilot(registration.length > 1 && registration.endsWith("\n"));
  verifyFile(join(directory, "cache-pilot.pin"), registration);
  if (digest) verifyFile(join(directory, "cache-pilot.used"), digest);
  requirePilot(stillPresent(directory, info) && owner === process.ppid);
}

// The worker owns the registration and writes the claim. Never create or
// refresh either file here. A failed check permanently retires this connection.
export function pilotBridge(
  directory: string,
  registration: string,
  owner: number,
  checkInventory?: (entries: readonly Entry[]) => void,
  checkFixture?: (targets: string[]) => void,
): (line: string) => string {
  let retired = false;
  let digest: string | undefined;
  const authorized = () => {
    if (retired || !digest) return false;
    try {
      verify(directory, registration, owner, digest);
      return true;
    } catch {
      retired = true;
      return false;
    }
  };
  const session = createCacheSession(
    defaultConfigPath,
    checkInventory,
    true,
    authorized,
  );
  return (line) => {
    try {
      requirePilot(!retired && !/[\r\n]/.test(line));
      const request = object(JSON.parse(line));
      if (request.operation === "perform") {
        requirePilot(!digest);
        digest = createHash("sha256").update(line, "utf8").digest("hex");
        requirePilot(authorized());
        const targets = request.targets;
        requirePilot(
          Array.isArray(targets) && targets.every((t) => typeof t === "string"),
        );
        checkFixture?.([...targets]);
      } else {
        requirePilot(request.operation === "scan");
        verify(directory, registration, owner);
      }
      const response = session(request);
      if (request.operation === "scan") verify(directory, registration, owner);
      return JSON.stringify(response);
    } catch {
      retired = true;
      throw new Error("Pilot unavailable");
    }
  };
}
