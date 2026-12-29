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
import type { WorktreeFixtures } from "./cache-selection.js";
import {
  createCacheSession,
  type FixturePolicy,
  type SessionProvider,
} from "./cache-session.js";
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

interface Claim {
  file: string;
  digest: string;
}

function batches(registration: string) {
  return registration.startsWith("storagebar-cache-batches-v1 ");
}

function verify(
  directory: string,
  registration: string,
  owner: number,
  claim?: Claim,
) {
  requirePilot(owner > 1 && owner === process.ppid && canonicalDir(directory));
  const info = lstatSync(directory, { bigint: true });
  requirePilot(info.isDirectory() && privateMode(info, 0o700n));
  requirePilot(registration.length > 1 && registration.endsWith("\n"));
  const pin = batches(registration) ? "cache-batches.pin" : "cache-pilot.pin";
  verifyFile(join(directory, pin), registration);
  if (claim) verifyFile(join(directory, claim.file), claim.digest);
  requirePilot(stillPresent(directory, info) && owner === process.ppid);
}

function firstClaim(id: unknown, line: string, routine: boolean): Claim {
  requirePilot(
    typeof id === "string" &&
      /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(id),
  );
  return {
    file: routine
      ? "cache-batch-" + id.toLowerCase() + ".used"
      : "cache-pilot.used",
    digest: createHash("sha256").update(line, "utf8").digest("hex"),
  };
}

function checkedTargets(targets: unknown) {
  requirePilot(
    Array.isArray(targets) && targets.every((t) => typeof t === "string"),
  );
  return [...targets] as string[];
}

type FixtureGuards = [
  checkInventory?: (entries: readonly Entry[]) => void,
  checkFixture?: (targets: string[]) => void,
  worktreeFixtures?: WorktreeFixtures,
  provider?: SessionProvider,
  policy?: FixturePolicy,
];

function startSession(
  guards: FixtureGuards,
  routine: boolean,
  authorized: () => boolean,
) {
  const [checkInventory, checkFixture, worktreeFixtures, provider, policy] =
    guards;
  const guarded = routine && checkInventory && checkFixture;
  requirePilot(!worktreeFixtures || guarded);
  requirePilot(!provider || (routine && !worktreeFixtures));
  requirePilot(!policy || (guarded && !provider && !worktreeFixtures));
  const mode = routine ? "batches" : true;
  const options = [worktreeFixtures, provider, policy] as const;
  return createCacheSession(
    defaultConfigPath,
    checkInventory,
    mode,
    authorized,
    ...options,
  );
}

// The worker owns the registration and writes the claim. Never create or
// refresh either file here. A failed check permanently retires this connection.
export function pilotBridge(
  directory: string,
  registration: string,
  owner: number,
  ...guards: FixtureGuards
): (line: string) => string {
  let retired = false;
  const check = (proof?: Claim) =>
    verify(directory, registration, owner, proof);
  const routine = batches(registration);
  const [, checkFixture, , , policy] = guards;
  let claim: Claim | undefined;
  const authorized = () => {
    if (retired || !claim) return false;
    try {
      check(claim);
      return true;
    } catch {
      retired = true;
      return false;
    }
  };
  const session = startSession(guards, routine, authorized);
  return (line) => {
    try {
      requirePilot(!retired && !/[\r\n]/.test(line));
      const request = object(JSON.parse(line));
      if (request.operation === "perform") {
        if (request.index === 0) {
          requirePilot(!claim);
          claim = firstClaim(request.id, line, routine);
        }
        requirePilot(authorized());
        const targets = checkedTargets(request.targets);
        checkFixture?.(targets);
      } else {
        requirePilot(
          request.operation === "scan" ||
            (policy && request.operation === "savePolicy"),
        );
        if (routine) claim = undefined;
        check();
      }
      const response = session(request);
      if (request.operation !== "perform") check();
      return JSON.stringify(response);
    } catch {
      retired = true;
      throw new Error("Pilot unavailable");
    }
  };
}
