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
assert(mode === "fresh" || mode === "seven-days");
const offset = mode === "fresh" ? 0 : 7 * 86_400_000;
process.stdout.write(JSON.stringify(bind(dir, offset)) + "\n");
