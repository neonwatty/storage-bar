import { Buffer } from "node:buffer";
import { randomUUID } from "node:crypto";
import { isAbsolute } from "node:path";
import { isDeepStrictEqual } from "node:util";
import { prepareCacheBatch } from "./cleanup.js";
import { loadConfig, object } from "./config.js";
import { manualHistory } from "./history.js";
import type { Entry } from "./model.js";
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

function inventory(configPath: string) {
  let plan: ReturnType<typeof report> | undefined;
  runScan("manual", (run) => {
    const config = loadConfig(configPath);
    const previous = manualHistory();
    plan = report(config, run, Date.now(), previous);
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

// One trusted connection owns one session. It supplies the effective config
// path, never the requesting client. No session state survives reconnection.
export function createCacheSession(
  configPath: string,
  checkInventory?: (entries: readonly Entry[]) => void,
) {
  requireValid(isAbsolute(configPath));
  const seen = new Set<string>();
  const issued = new Set<string>();
  let review: Review | undefined;

  return (input: unknown) => {
    const request = object(input);
    const { operation, requestID } = request;
    requireValid(typeof requestID === "string" && uuid.test(requestID));
    const key = requestID.toLowerCase();
    requireValid(!seen.has(key));
    seen.add(key);
    if (operation === "scan") {
      review = undefined;
      requireValid(Object.keys(request).length === 2);
      const plan = inventory(configPath);
      checkInventory?.(plan.entries);
      const token = randomUUID();
      review = { token, plan };
      return {
        requestID,
        token,
        report: Buffer.from(JSON.stringify(plan)).toString("base64"),
      };
    }
    requireValid(
      operation === "perform" &&
        review &&
        request.token === review.token &&
        Object.keys(request).length === 6,
    );
    const { id, targets, index } = selection(request);
    if (!review.selection) {
      requireValid(index === 0 && !issued.has(id.toLowerCase()));
      const batch = prepareCacheBatch(review.plan, targets, configPath);
      review.selection = { batch, id, targets, index: 0 };
      issued.add(id.toLowerCase());
    }
    const current = review.selection;
    requireValid(
      current.id === id &&
        current.index === index &&
        isDeepStrictEqual(current.targets, targets),
    );
    current.index++;
    const target = targets[index]!;
    const { status } = current.batch.next(target);
    return { requestID, target, status };
  };
}
