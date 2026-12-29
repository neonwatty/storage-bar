import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { dayMs } from "../dist/maintenance/model.js";

const phoenix = new Intl.DateTimeFormat("sv-SE", {
  timeZone: "America/Phoenix",
});

// The oldest observation is deliberately independent of any carried starts.
// Every fixture report describes only its own instant and engine state.
export function writeArchive(folder, current, days = 30) {
  return Array.from({ length: days }, (_, i) => {
    const time = Date.parse(current.observedAt) - (i + 1) * dayMs;
    const observedAt = new Date(time).toISOString();
    const file = join(folder, phoenix.format(time) + ".json");
    const objects = current.objects.map((row) => ({
      ...row,
      firstSeen: observedAt,
      since: observedAt,
      lastUsed: row.state === "referenced" ? observedAt : null,
      review: false,
    }));
    const plan = {
      mode: "plan",
      schemaVersion: 2,
      observedAt,
      issues: [],
      entries: objects
        .filter((r) => r.kind === "container")
        .map((row) => ({
          resource: "container",
          target: "/archived (" + row.id + ")",
          action: "remove",
          decision: "hold",
          reasons: ["Reference"],
        })),
      disk: { freeBytes: 1024 },
      activity: { available: true },
      dockerHistory: { engineId: current.engineId, observedAt, objects },
    };
    writeFileSync(file, JSON.stringify(plan));
    return file;
  });
}
