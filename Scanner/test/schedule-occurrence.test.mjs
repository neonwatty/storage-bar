import assert from "node:assert/strict";
import { readdirSync } from "node:fs";
import { test } from "node:test";
import { scanFixture, until } from "./scan-fixture.mjs";

test("two requests for one morning wait for Scan Now and publish once", async (t) => {
  const fixture = scanFixture(t);
  const manual = fixture.start("manual", { pause: true, fixedClock: true });
  await until(() => fixture.events().includes(manual.tag + " enter"));
  const requests = [1, 2].map(() =>
    fixture.start("scheduled", { fixedClock: true }),
  );
  await until(() =>
    requests.every((job) =>
      job.events().some(({ event }) => event === "waiting"),
    ),
  );
  assert.deepEqual(fixture.events(), [manual.tag + " enter"]);
  manual.release();
  assert.equal((await manual.closed).code, 0);
  for (const request of requests) assert.equal((await request.closed).code, 0);
  const winner = requests.find(
    (job) => job.events().at(-1).outcome === "complete",
  );
  assert.ok(winner);
  assert.deepEqual(requests.map((job) => job.events().at(-1).outcome).sort(), [
    "already-written",
    "complete",
  ]);
  assert.deepEqual(fixture.events(), [
    manual.tag + " enter",
    manual.tag + " exit",
    winner.tag + " enter",
    winner.tag + " exit",
  ]);
  assert.deepEqual(readdirSync(fixture.reports), ["2026-12-28.json"]);
});
