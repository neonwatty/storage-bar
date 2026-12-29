import { readFileSync } from "node:fs";
import { URL } from "node:url";
import { provider } from "../scripts/docker-fixtures/bound.mjs";

// Installed as test/pilot-projects.mjs inside the dedicated fixture only.
export function prepareProjects() {
  const file = new URL("./binding.json", import.meta.url);
  const binding = JSON.parse(readFileSync(file, "utf8"));
  return [undefined, undefined, undefined, provider(binding)];
}
