import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { exercise } from "./worktree-harness.mjs";

const substitutions = {
  "false command success": "exit 0",
  "checkout recreated":
    'mkdir -p "$HOME/fixture/.next" && echo new > "$HOME/fixture/.next/BUILD_ID" && /usr/bin/git "$@"',
  "a new checkout at the original path":
    '/usr/bin/git -C "$HOME/repo" worktree add --detach "$HOME/fixture" && /usr/bin/git "$@"',
  "missing branch proof": '/usr/bin/git "$@" && touch "$HOME/lost-ref"',
  "corrupted sibling pointer":
    '/usr/bin/git "$@" && echo "gitdir: /missing" > "$HOME/second project/.git"',
  "ignored build at the parked checkout":
    'echo late > "$(dirname "$(dirname "$8")")/recovery/fixture/.next/late" && /usr/bin/git "$@"',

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
    const home = exercise(
      t,
      `({ assert, base, first, second, fs, join, registered, prepare }) => {
      const batch = prepare([first, second]);
      fs.writeFileSync(join(base, "git"), ${JSON.stringify(script)}, { mode: 0o700 });
      assert.equal(batch.first(), "unverified");
      assert.equal(batch.next(), "held");
      assert.throws(batch.first);
      const stage = fs.readdirSync(base).find(s => s.startsWith(".storagebar-worktree-"));
      const parked = join(base, stage, "slot", "fixture");
      assert.equal(fs.readFileSync(join(base, "attempts"), "utf8"), "worktree\\nremove\\n--\\n" + parked + "\\n");
      assert.ok(registered().includes(second));
      assert.equal(fs.readFileSync(join(second, "app.js"), "utf8"), "tracked");
    }`,
    );
    const root = readdirSync(home).find((path) =>
      path.startsWith(".storagebar-worktree-"),
    );
    const parked = join(home, root, "recovery", "fixture");
    assert.equal(readFileSync(join(parked, "app.js"), "utf8"), "tracked");
    if (failure === "a new checkout at the original path") {
      assert.match(
        readFileSync(join(home, "fixture/.git"), "utf8"),
        /^gitdir: /,
      );
      assert.equal(
        readFileSync(join(home, "fixture/app.js"), "utf8"),
        "tracked",
      );
    }
    if (failure === "checkout recreated")
      assert.equal(
        readFileSync(join(home, "fixture/.next/BUILD_ID"), "utf8"),
        "new\n",
      );
    if (failure === "ignored build at the parked checkout")
      assert.equal(readFileSync(join(parked, ".next/late"), "utf8"), "late\n");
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

const writers = {
  "original path": 'echo late > "$8/.next/BUILD_ID"; exec /usr/bin/git "$@"',
  "moved path": '/usr/bin/git "$@" && echo late > "$9/.next/BUILD_ID"',
  "open descriptor":
    'exec 9>>"$8/.next/generated"; /usr/bin/git "$@" && echo late >&9',
};

for (const [when, write] of Object.entries(writers)) {
  test(
    "an ignored build arriving via " +
      when +
      " is restored with its registration",
    (t) => {
      const wrapper = `#!/bin/sh
if [ "$5 $6" = "worktree move" ] && [ "$8" = "$HOME/fixture" ]; then
  ${write}
  exit $?
fi
exec /usr/bin/git "$@"
`;
      const home = exercise(
        t,
        `({assert, fs, base, first, second, git, join, prepare, project, registered}) => {
      const batch = prepare([first]);
      fs.writeFileSync(join(base, "git"), ${JSON.stringify(wrapper)}, { mode: 0o700 });
      assert.equal(batch.first(), "held");
      assert.throws(batch.first);
      assert.deepEqual(registered(), [project, first, second]);
      assert.equal(git("-C", first, "rev-parse", "--show-toplevel"), first);
      assert.equal(git("-C", first, "symbolic-ref", "HEAD"), "refs/heads/fixture");
      assert.ok(!fs.readdirSync(base).some(name => name.startsWith(".storagebar-worktree-")));
    }`,
      );
      const descriptor = when === "open descriptor";
      const file = descriptor ? "generated" : "BUILD_ID";
      assert.equal(
        readFileSync(join(home, "fixture/.next", file), "utf8"),
        descriptor ? "disposablelate\n" : "late\n",
      );
    },
  );
}

test("a new user file at rollback preserves the new path and the staged edit", (t) => {
  const home = exercise(t, ({ assert, fs, base, first, join, prepare }) => {
    const batch = prepare([first]);
    const wrapper = `#!/bin/sh
if [ "$5 $6" = "worktree move" ]; then
  if [ "$8" = "$HOME/fixture" ]; then
    echo late > "$8/.next/BUILD_ID"
  else
    echo replacement > "$HOME/fixture/new-file"
  fi
fi
exec /usr/bin/git "$@"
`;
    fs.writeFileSync(join(base, "git"), wrapper, { mode: 0o700 });
    assert.equal(batch.first(), "unverified");
  });
  const stage = readdirSync(home).find((name) =>
    name.startsWith(".storagebar-worktree-"),
  );
  assert.equal(
    readFileSync(join(home, "fixture/new-file"), "utf8"),
    "replacement\n",
  );
  assert.equal(
    readFileSync(join(home, stage, "slot/fixture/.next/BUILD_ID"), "utf8"),
    "late\n",
  );
});
