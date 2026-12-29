import assert from "node:assert/strict";
import process from "node:process";
import { observe } from "./docker-fixtures/bound.mjs";

const [, , host, context, name, dir, offset, ...extra] = process.argv;
assert(
  host === "--macbook-air" &&
    context === "--context" &&
    name === "orbstack" &&
    dir &&
    /^(0|[1-9]\d*)$/.test(offset) &&
    !extra.length,
  "Specify --macbook-air --context orbstack PRIVATE_DIRECTORY OFFSET_MS",
);
const { observedAt, fixtureOffset, entries } = observe(dir, Number(offset));
process.stdout.write(
  JSON.stringify({
    observedAt,
    fixtureOffset,
    images: entries
      .filter((entry) => entry.resource === "image")
      .map(({ decision, reasons }) => ({ decision, reasons })),
  }) + "\n",
);
