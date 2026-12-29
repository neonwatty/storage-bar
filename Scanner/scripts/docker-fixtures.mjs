import { strict as assert } from "node:assert";
import process from "node:process";
import { withJournal } from "./docker-fixtures/store.mjs";
import { connect } from "./docker-fixtures/host.mjs";
import { next, session } from "./docker-fixtures/session.mjs";

try {
  const [, , target, flag, context, dir, action, ...extra] = process.argv;
  assert(
    target === "--macbook-air" &&
      flag === "--context" &&
      context === "orbstack" &&
      !extra.length &&
      [
        "preflight",
        "setup",
        "controls",
        "images",
        "inspect",
        "verify-empty",
        "restart",
        "reference",
        "recover",
        "resume",
        "teardown",
        "interrupt",
      ].includes(action),
    "Specify --macbook-air --context orbstack PRIVATE_DIRECTORY ACTION",
  );
  const result = withJournal(
    dir,
    action === "preflight",
    (journal, expected, lock) => {
      let client;
      try {
        client = connect(dir, expected, journal.state?.pins, lock);
      } catch (error) {
        if (journal.state)
          journal.save({
            ...journal.state,
            event: "host-held",
            reason: error.message.split("\n")[0],
            at: new Date().toISOString(),
          });
        throw error;
      }
      return session(client, dir, journal, action);
    },
  );
  process.stdout.write(
    JSON.stringify({
      phase: result.phase,
      images: result.inventory.images.length,
      containers: result.inventory.containers.length,
      nextStep: next(result) ?? null,
    }) + "\n",
  );
} catch (error) {
  process.stderr.write(
    "Docker fixture held. " + error.message.split("\n")[0] + "\n",
  );
  process.exitCode = 1;
}
