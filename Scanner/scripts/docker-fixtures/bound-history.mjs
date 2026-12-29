import assert from "node:assert/strict";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { randomUUID } from "node:crypto";
import {
  completeHistory,
  date,
} from "../../dist/maintenance/history-archive.js";
import { dayMs } from "../../dist/maintenance/model.js";
import { readPrivate } from "./store.mjs";
import { hash } from "./host.mjs";

const fileName = /^observation-\d{4}-\d\d-\d\d-[a-f0-9-]{36}\.json$/;

function validOffset(offset) {
  assert(
    Number.isSafeInteger(offset) && offset >= 0 && offset <= 45 * dayMs,
    "Missing or invalid test clock",
  );
}

// A clock change is committed with one independent inventory. No advancing a
// timestamp on an older observation, no reading from the daily report folder.
export function controlledClock(binding, records, advance) {
  const observations = records.filter(
    (record) => record.event === "observation",
  );
  const last = observations.at(-1)?.observation;
  const offset = advance ?? (last ? last.offset : 0);
  validOffset(offset);
  if (advance !== undefined && last)
    assert(advance > last.offset, "Clock must advance");
  const now = () => Date.now() + offset;
  return {
    offset,
    now,
    previous: (when) => previous(observations, binding, when, offset),
  };
}

export function compareHistory(history, inventory, engineId) {
  assert.equal(history.engineId, engineId);
  const { containers, images } = inventory;
  assert.deepEqual(
    history.objects.map((row) => row.id).sort(),
    [...images, ...containers].map((item) => item.id).sort(),
  );
  for (const item of containers) {
    const row = history.objects.find((row) => row.id === item.id);
    assert.equal(row.image, item.image, "Container image changed");
    assert.equal(row.state, item.status, "Container state changed");
  }
}

function previous(observations, binding, when, offset) {
  const history = [];
  for (const {
    observation: entry,
    inventory,
    pins,
  } of observations.toReversed()) {
    validOffset(entry.offset);
    assert(entry.offset <= offset, "Clock moved backwards");
    assert.match(entry.file, fileName);
    const bytes = readPrivate(join(binding.dir, entry.file));
    assert.equal(hash(bytes), entry.digest, "Observation changed");
    const plan = JSON.parse(bytes);
    assert.equal(plan.fixtureFingerprint, binding.fingerprint);
    assert.equal(plan.fixtureOffset, entry.offset);
    const record = completeHistory(plan);
    assert(record, "Incomplete observation");
    compareHistory(record, inventory, pins.expected.engineId);
    assert.equal(record.observedAt, entry.observedAt);
    const observed = Date.parse(record.observedAt);
    assert(entry.file.startsWith("observation-" + date.format(observed) + "-"));
    assert(observed < when, "Non-advancing observation");
    // Multiple private scans on one day all count as evidence, including a
    // stopped reference. Missing Phoenix days cannot be skipped even when a
    // late scan and an early scan are within 36 hours of each other.
    const day = date.format(observed);
    if (day !== date.format(when) && day !== date.format(when - dayMs)) break;
    history.push(record);
    when = observed;
    offset = entry.offset;
  }
  return history;
}

export function archive({ plan, journal }) {
  const { state } = journal;
  const dated = plan.fixtureOffset !== undefined;
  const day = dated ? date.format(Date.parse(plan.observedAt)) + "-" : "";
  const file = "observation-" + day + randomUUID() + ".json";
  const bytes = JSON.stringify(plan);
  writeFileSync(join(state.dir, file), bytes, {
    mode: 0o600,
    flag: "wx",
    flush: true,
  });
  if (dated)
    journal.save({
      ...state,
      event: "observation",
      at: new Date().toISOString(),
      observation: {
        file,
        observedAt: plan.observedAt,
        offset: plan.fixtureOffset,
        digest: hash(bytes),
      },
    });
  return plan;
}
