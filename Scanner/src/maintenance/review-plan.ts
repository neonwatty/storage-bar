import { object } from "./config.js";
import { imageEntry, shortHistory, type HistorySource } from "./history.js";
import { completeHistory } from "./history-archive.js";
import type { Selection } from "./review.js";

type RecordFields = Record<string, unknown>;

export function imageSelections(
  data: RecordFields,
  observedAt: string,
  previous?: HistorySource,
) {
  if (data.dockerHistory === undefined) return { selected: [], held: {} };
  const current = completeHistory(data, previous);
  if (!current || current.observedAt !== observedAt)
    throw new Error("Invalid Docker history");
  const selected: Selection[] = [];
  const held = {
    referenced: 0,
    [shortHistory]: 0,
  };
  for (const row of current.objects) {
    if (row.kind !== "image") continue;
    if (row.review) {
      const entry = imageEntry(row);
      selected.push({
        bucket: "image",
        action: "review",
        target: entry.target,
        reason: entry.reasons[0]!,
        estimatedBytes: null,
      });
    } else if (row.state === "referenced") {
      held.referenced++;
    } else {
      held[shortHistory]++;
    }
  }
  return { selected, held };
}

export function readReviewPlan(input: unknown) {
  const data = object(input);
  const observedAt = data.observedAt;
  if (
    data.mode !== "plan" ||
    data.schemaVersion !== 2 ||
    typeof observedAt !== "string" ||
    !Number.isFinite(Date.parse(observedAt)) ||
    !Array.isArray(data.entries) ||
    !Array.isArray(data.issues) ||
    data.issues.length
  )
    throw new Error("Require a complete version 2 storage plan");
  const policy =
    data.reviewPolicy === undefined ? {} : object(data.reviewPolicy);
  const history =
    data.dockerHistory === undefined ? {} : object(data.dockerHistory);
  const engine =
    typeof history.engineId === "string" ? history.engineId : undefined;
  return {
    data,
    observedAt,
    entries: data.entries.map(object),
    policy,
    engine,
  };
}
