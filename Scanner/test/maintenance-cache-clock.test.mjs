import assert from "node:assert/strict";
import { test } from "node:test";
import { dayMs, atLeastDaysOld } from "../dist/maintenance/model.js";
import { modifiedAt } from "../dist/maintenance/system.js";

test("one nanosecond of remaining idle time holds generated output", () => {
  const now = Date.parse("2026-12-04T12:00:00Z");
  for (const days of [7, 14]) {
    const instant = BigInt(now - days * dayMs) * 1_000_000n;
    for (const delta of [-1n, 0n, 1n]) {
      const last = modifiedAt({ mtimeNs: instant + delta });
      assert.equal(atLeastDaysOld(last, days, now), delta <= 0n);
    }
  }
});
