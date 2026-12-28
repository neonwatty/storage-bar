#!/usr/bin/env node
import console from "node:console";
import process from "node:process";
import { isAbsolute } from "node:path";
import { parseArgs } from "node:util";
import { daily } from "./dist/maintenance/daily.js";

const usage =
  "Usage: storage-maintenance-daily --config <absolute-file> --report-dir <absolute-directory>";

try {
  const { values } = parseArgs({
    options: {
      config: { type: "string" },
      "report-dir": { type: "string" },
      help: { type: "boolean", short: "h" },
    },
  });
  const { config, "report-dir": reportDir } = values;
  if (values.help) {
    console.log(usage);
  } else if (
    !config ||
    !reportDir ||
    !isAbsolute(config) ||
    !isAbsolute(reportDir)
  ) {
    throw new Error(usage);
  } else {
    process.exitCode = daily(reportDir, config, Date.now());
  }
} catch (error) {
  console.error(error instanceof Error ? error.message : usage);
  process.exitCode = 1;
}
