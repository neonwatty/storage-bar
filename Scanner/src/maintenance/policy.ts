import { randomUUID } from "node:crypto";
import {
  builtInProtections,
  configFingerprint,
  editableKeys,
  object,
  resolveConfig,
  type Config,
  type ConfigMode,
} from "./config.js";
import { generatedMinimum, imageReviewDays } from "./model.js";

// Only custom protections are editable. Never serialize the expanded Config
// back to disk, as that would also persist implicit roots and defaults.
export function policySettings(config: Config) {
  const builtIn = builtInProtections();
  const { generatedDays, worktreeDays, stoppedDays, protectedPaths } = config;
  return {
    schemaVersion: 1,
    configFingerprint: configFingerprint(config),
    editable: {
      generatedDays,
      worktreeDays,
      stoppedDays,
      protectedPaths: protectedPaths.filter((path) => !builtIn.includes(path)),
    },
    humanOrUnattributedDays: generatedMinimum(generatedDays, false),
    builtInProtectedPaths: builtIn,
    imageReviewDays,
  };
}

// Pure validation and serialization. A writer must read the source and
// compare the expected fingerprint while holding its lock. Restoring old
// values is a new revision, so it cannot revive an earlier approval.
export function revisedPolicy(
  source: unknown,
  expectedFingerprint: string,
  settings: unknown,
  mode: ConfigMode = "standard",
) {
  const input = object(source);
  if (configFingerprint(resolveConfig(input, mode)) !== expectedFingerprint)
    throw new Error("Stale policy");
  const edit = object(settings);
  if (
    Object.keys(edit).length !== editableKeys.length ||
    !editableKeys.every((key) => Object.hasOwn(edit, key))
  )
    throw new Error("Expected all editable rules");
  const document = {
    ...input,
    ...edit,
    policyRevision: "v1:" + randomUUID(),
  };
  const validated = policySettings(resolveConfig(document, mode));
  return { ...document, ...validated.editable };
}
