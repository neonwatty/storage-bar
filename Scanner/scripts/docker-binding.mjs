import assert from "node:assert/strict";
import process from "node:process";
import { bind } from "./docker-fixtures/bound.mjs";

const [, , host, context, name, dir, mode, ...extra] = process.argv;
assert(
  host === "--macbook-air" &&
    context === "--context" &&
    name === "orbstack" &&
    dir &&
    !extra.length,
);
assert(["fresh", "seven-days", "image-history"].includes(mode));
const offset = mode === "seven-days" ? 7 * 86_400_000 : 0;
process.stdout.write(
  JSON.stringify(bind(dir, offset, undefined, mode === "image-history")) + "\n",
);
