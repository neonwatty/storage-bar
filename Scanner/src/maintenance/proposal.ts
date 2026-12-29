import { basename } from "node:path";
import type { decode } from "./status-snapshot.js";

export interface ProposalRequest {
  observation: string;
  targets: string[];
}

type Inventory = NonNullable<ReturnType<typeof decode>["inventory"]>;
type Review = NonNullable<Inventory["review"]> & {
  observedAt: string;
  fixtureOffsetMilliseconds?: number;
};

function effect(item: Review["candidates"][number]) {
  switch (item.resource) {
    case "worktree":
      return "removeLinkedCheckoutKeepBranch";
    case "container":
      return "removeStoppedContainerKeepImage";
    case "image":
      return "removeImageAndReferences";
    case "generated-output":
      return basename(item.target) === "node_modules"
        ? "removeDependenciesRequireReinstall"
        : "removeGeneratedOutput";
    default:
      throw new Error("Unsupported resource");
  }
}

// Match the app's exact subsequence. Never sort, expand, silently drop or
// select a replacement for an input that no longer matches this observation.
export function propose(request: ProposalRequest, review: Review) {
  const unavailable = (reason: string) => ({
    schemaVersion: 1,
    status: "unavailable",
    reason,
  });
  if (request.observation.toLowerCase() !== review.observationID.toLowerCase())
    return unavailable("observationChanged");
  const { candidates, ...context } = review;
  const selected = new Set(request.targets);
  const rows = candidates.filter((row) => selected.has(row.target));
  if (
    rows.length === 0 ||
    rows.length !== request.targets.length ||
    rows.some((row, i) => row.target !== request.targets[i]) ||
    rows.some((row) => row.covered?.some((path) => selected.has(path))) ||
    (rows.length > 1 && rows.some((row) => row.resource === "image"))
  )
    return unavailable("invalidSelection");
  return {
    schemaVersion: 1,
    status: "proposed",
    ...context,
    selection: rows.map((row) => ({ ...row, expectedEffect: effect(row) })),
  };
}
