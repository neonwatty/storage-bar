import { Buffer } from "node:buffer";
import { randomUUID } from "node:crypto";
import { isAbsolute } from "node:path";
import { isDeepStrictEqual } from "node:util";
import type { CacheStatus, WorktreeFixtures } from "./cache-selection.js";
import { absent, pendingCache } from "./cache-staging.js";
import { prepareCacheBatch } from "./cleanup.js";
import { type ConfigMode, loadConfig, object } from "./config.js";
import { manualHistory } from "./history-archive.js";
import { identity } from "./identity.js";
import type { Entry } from "./model.js";
import type { policySettings } from "./policy.js";
import { report } from "./report.js";
import { runScan } from "./scan-run.js";

const uuid = /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i;

interface Review {
  token: string;
  plan: ReturnType<typeof report>;
  selection?: {
    batch: ReturnType<typeof prepareCacheBatch>;
    targets: string[];
    id: string;
    index: number;
  };
}

function requireValid(condition: unknown): asserts condition {
  if (!condition) throw new Error("Invalid cache session request");
}

function consumeRequestID(value: unknown, seen: Set<string>) {
  requireValid(typeof value === "string" && uuid.test(value));
  const key = value.toLowerCase();
  requireValid(!seen.has(key));
  seen.add(key);
  return value;
}

function inventory(configPath: string, mode: ConfigMode) {
  let plan: ReturnType<typeof report> | undefined;
  runScan("manual", (run) => {
    const config = loadConfig(configPath, mode);
    const observed = Date.now();
    const previous = manualHistory(undefined, observed);
    plan = report(config, run, observed, previous);
    return plan.issues.length
      ? { status: 2, outcome: "incomplete" }
      : { status: 0, outcome: "complete" };
  });
  requireValid(plan && !plan.issues.length);
  return plan;
}

function selection(request: Record<string, unknown>) {
  const { id, index, targets } = request;
  requireValid(
    typeof id === "string" &&
      uuid.test(id) &&
      Array.isArray(targets) &&
      targets.every((path) => typeof path === "string") &&
      typeof index === "number" &&
      Number.isSafeInteger(index) &&
      index >= 0 &&
      index < targets.length,
  );
  return { id, index, targets: [...targets] as string[] };
}

function advance(
  current: NonNullable<Review["selection"]>,
  { id, index, targets }: ReturnType<typeof selection>,
): { target: string; status: CacheStatus; detail?: string } {
  requireValid(
    current.id === id &&
      current.index === index &&
      isDeepStrictEqual(current.targets, targets),
  );
  current.index++;
  return current.batch.next(targets[index]!);
}

function pilotRemoval(
  plan: Review["plan"],
  id: string,
  target: string,
  status: CacheStatus,
) {
  if (status !== "removed" && status !== "alreadyRemoved") return;
  const row = plan.entries.find((entry) => entry.target === target);
  const engine = plan.dockerHistory?.engineId;
  if (!row?.approval || !row.project || !engine) return;
  return {
    id,
    target,
    project: row.project,
    root: row.approval.root,
    rootId: row.approval.rootId,
    policy: plan.reviewPolicy.configFingerprint,
    engine,
  };
}

// Absence from inventory alone could mean the checkout vanished or was
// replaced. Attach evidence only to a fresh response on this connection.
function encodedReport(
  plan: Review["plan"],
  removal: ReturnType<typeof pilotRemoval>,
  worktreeRehearsal: boolean,
) {
  let confirmedPilotID: string | undefined;
  if (removal) {
    const { id, target, project, root, rootId, policy, engine } = removal;
    try {
      if (
        plan.reviewPolicy.configFingerprint === policy &&
        plan.dockerHistory?.engineId === engine &&
        plan.entries.some(
          (e) =>
            e.resource === "worktree" &&
            e.target === root &&
            e.project === project,
        ) &&
        !plan.entries.some((e) => e.target === target) &&
        identity(root) === rootId &&
        !pendingCache(target) &&
        absent(target)
      )
        confirmedPilotID = id;
    } catch {
      // Missing filesystem evidence leaves the fresh report unconfirmed.
    }
  }
  const output = worktreeRehearsal
    ? { ...plan, worktreeRehearsal }
    : confirmedPilotID
      ? { ...plan, confirmedPilotID }
      : plan;
  return Buffer.from(JSON.stringify(output)).toString("base64");
}

function sessionMode(
  configPath: string,
  pilot: boolean | "batches",
): ConfigMode {
  requireValid(
    isAbsolute(configPath) &&
      (typeof pilot === "boolean" || pilot === "batches"),
  );
  return pilot === "batches" ? "batches" : pilot ? "pilot" : "standard";
}

// Set by the paired worker at startup. No wire field can replace either
// operation, and an alternate inventory must supply its own batch boundary.
export interface SessionProvider {
  inventory: typeof inventory;
  prepare: typeof prepareCacheBatch;
}

type PolicySnapshot = ReturnType<typeof policySettings> & { choices: string[] };

// Supplied only by the signed policy rehearsal. A client cannot provide a
// policy directory, choose a provider or enable editing on another session.
export interface FixturePolicy {
  read(): PolicySnapshot;
  save(expected: string, edit: unknown): PolicySnapshot;
}

function savePolicy(
  policy: FixturePolicy | undefined,
  request: Record<string, unknown>,
) {
  const update = object(request.policy);
  const { expected, editable } = update;
  requireValid(
    policy &&
      Object.keys(request).length === 3 &&
      Object.keys(update).length === 2 &&
      typeof expected === "string",
  );
  return policy.save(expected, editable);
}

function performSelection(
  review: Review,
  selected: ReturnType<typeof selection>,
  issued: Set<string>,
  prepare: (targets: string[]) => ReturnType<typeof prepareCacheBatch>,
) {
  if (!review.selection) {
    const { id, targets, index } = selected;
    requireValid(index === 0 && !issued.has(id.toLowerCase()));
    review.selection = { batch: prepare(targets), id, targets, index: 0 };
    issued.add(id.toLowerCase());
  }
  return advance(review.selection, selected);
}

function reviewedScan(
  plan: Review["plan"],
  settings: PolicySnapshot | undefined,
  check?: (entries: readonly Entry[]) => void,
): Review {
  requireValid(
    !settings ||
      settings.configFingerprint === plan.reviewPolicy.configFingerprint,
  );
  check?.(plan.entries);
  return { token: randomUUID(), plan };
}

const local: SessionProvider = { inventory, prepare: prepareCacheBatch };

// One trusted connection owns one session. It supplies the effective config
// path, never the requesting client. No session state survives reconnection.
export function createCacheSession(
  configPath: string,
  checkInventory?: (entries: readonly Entry[]) => void,
  pilot: boolean | "batches" = false,
  authorized?: () => boolean,
  worktreeFixtures?: WorktreeFixtures,
  provider: SessionProvider = local,
  policy?: FixturePolicy,
) {
  const mode = sessionMode(configPath, pilot);
  const guarded = mode === "batches" && checkInventory && authorized;
  requireValid(!worktreeFixtures || guarded);
  requireValid(!policy || (guarded && provider === local && !worktreeFixtures));
  const seen = new Set<string>();
  const issued = new Set<string>();
  let review: Review | undefined;
  let removal: ReturnType<typeof pilotRemoval>;

  return (input: unknown) => {
    const request = object(input);
    const { operation } = request;
    const requestID = consumeRequestID(request.requestID, seen);
    const settings = policy?.read();
    if (operation === "savePolicy") {
      review = undefined;
      return { requestID, policy: savePolicy(policy, request) };
    }
    if (operation === "scan") {
      review = undefined;
      requireValid(Object.keys(request).length === 2);
      const plan = provider.inventory(configPath, mode);
      review = reviewedScan(plan, settings, checkInventory);
      return {
        requestID,
        token: review.token,
        ...(settings ? { policy: settings } : {}),
        report: encodedReport(plan, removal, !!worktreeFixtures),
      };
    }
    requireValid(
      operation === "perform" &&
        review &&
        request.token === review.token &&
        Object.keys(request).length === 6,
    );
    const selected = selection(request);
    const { plan } = review;
    const args = [configPath, mode, authorized, worktreeFixtures] as const;
    const prepare = (targets: string[]) =>
      provider.prepare(plan, targets, ...args);
    const result = performSelection(review, selected, issued, prepare);
    const { target, status, detail } = result;
    if (pilot === true)
      removal = pilotRemoval(review.plan, selected.id, target, status);
    return { requestID, target, status, ...(detail ? { detail } : {}) };
  };
}
