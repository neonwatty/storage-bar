import { test } from "node:test";
import { exercise } from "./worktree-harness.mjs";

const substitutions = {
  "false command success": "exit 0",
  "checkout recreated": '/usr/bin/git "$@" && mkdir "$8"',
  "missing branch proof": '/usr/bin/git "$@" && touch "$HOME/lost-ref"',
  "registration still present": 'mv "$8" "$HOME/saved"',
  "interrupted command": "exit 1",
};

for (const [failure, substitute] of Object.entries(substitutions)) {
  test("unverified removal stops sibling after " + failure, (t) => {
    const script = `#!/bin/sh
if [ "$5 $6" = "worktree remove" ]; then
  printf '%s\\n' "$5" "$6" "$7" "$8" >> "$HOME/attempts"
  ${substitute}
  exit $?
fi
if [ -f "$HOME/lost-ref" ] && [ "$5" = "show-ref" ]; then exit 1; fi
exec /usr/bin/git "$@"
`;
    exercise(
      t,
      `({ assert, base, first, second, fs, join, registered, prepare }) => {
      const batch = prepare([first, second]);
      fs.writeFileSync(join(base, "git"), ${JSON.stringify(script)}, { mode: 0o700 });
      assert.equal(batch.first(), "unverified");
      assert.equal(batch.next(), "held");
      assert.throws(batch.first);
      assert.equal(fs.readFileSync(join(base, "attempts"), "utf8"), "worktree\\nremove\\n--\\n" + first + "\\n");
      assert.ok(registered().includes(second));
      assert.equal(fs.readFileSync(join(second, "app.js"), "utf8"), "tracked");
    }`,
    );
  });
}

test("revoking the claim after the fresh inventory but before Git holds the checkout", (t) => {
  exercise(
    t,
    ({
      assert,
      base,
      project,
      first,
      second,
      fs,
      join,
      registered,
      prepare,
    }) => {
      const batch = prepare([first]);
      // A fresh planner pass and the final idle check each query process use.
      // Withhold the claim only on that second query.
      const script = `#!/bin/sh
if [ -f "$HOME/rechecked" ]; then
  mv "$HOME/claims/cache-batch-${batch.id}.used" "$HOME/revoked"
fi
touch "$HOME/rechecked"
echo n/unrelated
`;
      fs.writeFileSync(join(base, "lsof"), script);
      assert.equal(batch.first(), "held");
      assert.ok(fs.existsSync(join(base, "revoked")));
      assert.deepEqual(registered(), [project, first, second]);
      assert.equal(
        fs.readFileSync(join(first, ".next/generated"), "utf8"),
        "disposable",
      );
    },
  );
});
