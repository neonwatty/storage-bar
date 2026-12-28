import { object } from "./config.js";
import { dayMs } from "./model.js";
import type { Selection } from "./review.js";

type RecordFields = Record<string, unknown>;

export function imageSelections(data: RecordFields, observedAt: string) {
  if (data.dockerHistory === undefined) return { selected: [], held: {} };
  const history = object(data.dockerHistory);
  if (history.observedAt !== observedAt || !Array.isArray(history.objects))
    throw new Error("Invalid Docker history");
  const selected: Selection[] = [];
  const held = {
    referenced: 0,
    "Less than 30 days continuously unreferenced": 0,
  };
  for (const item of history.objects.map(object)) {
    if (item.kind !== "image") continue;
    const since = typeof item.since === "string" ? Date.parse(item.since) : NaN;
    if (
      typeof item.id !== "string" ||
      !/^sha256:[a-f0-9]{64}$/.test(item.id) ||
      !Number.isFinite(since) ||
      since > Date.parse(observedAt)
    )
      throw new Error("Invalid Docker image history");
    if (item.state === "referenced") {
      held.referenced++;
    } else if (item.state !== "unreferenced") {
      throw new Error("Invalid Docker image state");
    } else if (
      item.review === true &&
      Date.parse(observedAt) - since >= 30 * dayMs
    ) {
      selected.push({
        bucket: "image",
        action: "remove",
        target: item.id,
        reason: `Continuously unreferenced since ${item.since}`,
        estimatedBytes: null,
        checkpoint: item.since,
      });
    } else {
      held["Less than 30 days continuously unreferenced"]++;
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
