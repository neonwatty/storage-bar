import { readFileSync } from "node:fs";
import { readPrivateFile } from "./status.js";
import { requestCleanup } from "./request.js";
import { basename, resolve } from "node:path";
import { isDeepStrictEqual } from "node:util";
import { cacheSelection, manifest } from "./cache-selection.js";
import { configFingerprint, defaultConfigPath, loadConfig } from "./config.js";
import { dayMs } from "./model.js";
import { parseJSON } from "./status-json.js";
import { decode } from "./status-snapshot.js";

interface ApplyOptions {
  target?: string | undefined;
  config?: string | undefined;
  report?: unknown;
}

// A legacy scanner plan can constrain the request, never authorize it. Require
// the very same observation and effective policy, not just matching pathnames.
function comparePlan(
  input: unknown,
  paths: string[],
  config: string,
  observedAt: string,
  engine: string,
  policy: string,
  target?: string,
) {
  const ordered = manifest(input, Date.now())
    .filter((row) => target === undefined || row.target === target)
    .map((row) => row.target);
  const { scope } = cacheSelection(input, ordered, config, "batches");
  if (
    new Date(scope.observed).toISOString() !== observedAt ||
    scope.engine !== engine ||
    scope.policy !== policy ||
    !isDeepStrictEqual(ordered, paths)
  )
    throw new Error("Report changed. Review the current app scan.");
}

export function applyRequest(raw: string, options: ApplyOptions) {
  const { config, target, report } = options;
  const { version, inventory, now, fixture } = decode(
    parseJSON(raw),
    Date.now(),
    true,
  );
  if (version !== 6 || fixture.fixtureOffsetMilliseconds !== undefined)
    throw new Error("Requires a connected app review on the real clock");
  if (!inventory?.review || now - Date.parse(inventory.observedAt) > dayMs)
    throw new Error("Scan again in the app before requesting cleanup");
  const { candidates, observationID, policyFingerprint, engine } =
    inventory.review;
  if (
    config !== undefined &&
    configFingerprint(loadConfig(config, "batches")) !== policyFingerprint
  )
    throw new Error(
      "Effective policy changed. Check the config and the fixture HOME.",
    );
  const paths = candidates
    .filter(
      (row) =>
        row.resource === "generated-output" &&
        (target === undefined || row.target === target),
    )
    .map((row) => row.target);
  if (
    !paths.length ||
    paths.some(
      (path) =>
        ![".next", ".next-local", "node_modules"].includes(basename(path)),
    )
  )
    throw new Error("Target is not a reviewed cache");
  if (report !== undefined)
    comparePlan(
      report,
      paths,
      config ?? defaultConfigPath,
      inventory.observedAt,
      engine,
      policyFingerprint,
      target,
    );
  return { observation: observationID, targets: paths };
}

// Compatibility entry point. Terminal access is a prerequisite only. No
// terminal response or plan can satisfy the app's approval check.
export async function legacyApply(
  file: string,
  snapshot?: string,
  config?: string,
  target?: string,
) {
  if (!process.stdin.isTTY || !process.stderr.isTTY)
    throw new Error("Use an interactive terminal to request app review");
  const path = resolve(snapshot ?? file);
  if (basename(path) !== "status.json")
    throw new Error("Supply the current app status.json with --snapshot");
  const raw = readPrivateFile(path);
  const report =
    snapshot === undefined ? undefined : parseJSON(readFileSync(file, "utf8"));
  const request = applyRequest(raw, { config, target, report });
  return requestCleanup(path, request, raw, true);
}
