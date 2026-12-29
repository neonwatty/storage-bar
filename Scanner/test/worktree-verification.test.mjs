import process from "node:process";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { exercise } from "./worktree-harness.mjs";

test("CLI verification distinguishes a moved checkout, a verified removal and a lost branch", (t) => {
  exercise(t, ({ assert, prepare, verify, first, second, git, base, join }) => {
    assert.equal(verify(first), "present");
    assert.equal(prepare([first]).first(), "removed");
    assert.equal(verify(first), "verified");
    git("worktree", "move", "--", second, join(base, "moved"));
    assert.equal(verify(second), "unverified");
    git("update-ref", "-d", "refs/heads/fixture");
    assert.equal(verify(first), "unverified");
  });
});

for (const operation of ["move", "remove"]) {
  test("CLI reports unverified after interrupted Git " + operation, (t) => {
    const script = `#!/bin/sh
if [ "$5 $6" = "worktree ${operation}" ]; then
  /usr/bin/git "$@" || exit 2
  exit 1
fi
exec /usr/bin/git "$@"
`;
    exercise(
      t,
      `({assert, base, fs, first, second, join, prepare, verify, registered}) => {
      const batch = prepare([first, second]);
      fs.writeFileSync(join(base, "git"), ${JSON.stringify(script)}, { mode: 0o700 });
      assert.equal(batch.first(), "unverified");
      assert.equal(batch.next(), "held");
      assert.equal(registered().length, ${operation === "move" ? 3 : 2});
      assert.ok(!fs.existsSync(first));
      assert.equal(verify(first), "unverified");
      assert.equal(verify(second), "present");
    }`,
    );
  });
}

const mutations = {
  "branch removed":
    '/usr/bin/git -C "$HOME/repo" update-ref -d refs/heads/fixture',
  "publication lost":
    '/usr/bin/git -C "$HOME/repo" update-ref -d refs/remotes/origin/main',
  "broken sibling pointer":
    'echo "gitdir: /missing" > "$HOME/second project/.git"',
};
for (const [change, mutate] of Object.entries(mutations)) {
  test(
    "retain recovery bytes for a late verification failure with " + change,
    (t) => {
      const script = `#!/bin/sh
if [ ! -d "$HOME/repo/.git/worktrees/fixture" ]; then
  ${mutate}
  touch "$HOME/triggered"
fi
echo n/unrelated
`;
      const home = exercise(
        t,
        `({ assert, base, fs, first, second, join, prepare, verify }) => {
      const batch = prepare([first, second]);
      fs.writeFileSync(join(base, "lsof"), ${JSON.stringify(script)});
      assert.equal(batch.first(), "unverified");
      assert.equal(batch.next(), "held");
      assert.ok(fs.existsSync(join(base, "triggered")));
      assert.equal(verify(first), "unverified");
    }`,
      );
      const stage = readdirSync(home).find((name) =>
        name.startsWith(".storagebar-worktree-"),
      );
      const data = join(home, stage, "recovery", "fixture");
      assert.equal(readFileSync(join(data, "app.js"), "utf8"), "tracked");
      assert.equal(
        readFileSync(join(data, ".next/generated"), "utf8"),
        "disposable",
      );
    },
  );
}

test("a lost branch after the last unlink cannot produce a success receipt", (t) => {
  exercise(t, ({ assert, base, fs, first, second, join, prepare, verify }) => {
    const batch = prepare([first, second]);
    const script = `#!/bin/sh
for stage in "$HOME"/.storagebar-worktree-*; do
  if [ -d "$stage/recovery" ] && [ ! -d "$stage/recovery/fixture" ] && [ ! -f "$HOME/triggered" ]; then
    /usr/bin/git -C "$HOME/repo" update-ref -d refs/heads/fixture
    touch "$HOME/triggered"
  fi
done
exec /usr/bin/git "$@"
`;
    fs.writeFileSync(join(base, "git"), script, { mode: 0o700 });
    assert.equal(batch.first(), "unverified");
    assert.equal(batch.next(), "held");
    assert.ok(fs.existsSync(join(base, "triggered")));
    assert.equal(verify(first), "unverified");
  });
});

test("CLI verification cannot rely on porcelain alone for a surviving sibling", (t) => {
  exercise(t, ({ assert, prepare, verify, fs, join, first, second }) => {
    assert.equal(prepare([first]).first(), "removed");
    assert.equal(verify(first), "verified");
    fs.writeFileSync(join(second, ".git"), "gitdir: /missing\n");
    assert.equal(verify(first), "unverified");
  });
});

test("a later parked sibling does not invalidate an earlier verified removal", (t) => {
  exercise(t, ({ assert, prepare, verify, fs, join, first, second, base }) => {
    const batch = prepare([first, second]);
    assert.equal(batch.first(), "removed");
    const script = `#!/bin/sh
if [ "$5 $6" = "worktree remove" ]; then
  /usr/bin/git "$@" || exit 2
  exit 1
fi
exec /usr/bin/git "$@"
`;
    fs.writeFileSync(join(base, "git"), script, { mode: 0o700 });
    assert.equal(batch.next(), "unverified");
    assert.equal(verify(first), "verified");
    assert.equal(verify(second), "unverified");
    const stage = fs
      .readdirSync(base)
      .find((n) => n.startsWith(".storagebar-worktree-"));
    const recovery = join(base, stage, "recovery");
    fs.renameSync(join(recovery, "second project"), join(recovery, "renamed"));
    assert.equal(verify(second), "unverified");
    const archive = join(recovery, "archive");
    fs.mkdirSync(archive);
    fs.renameSync(join(recovery, "renamed"), join(archive, "renamed"));
    assert.equal(verify(second), "unverified");
    assert.equal(verify(first), "verified");
    assert.equal(
      fs.readFileSync(join(archive, "renamed", "app.js"), "utf8"),
      "tracked",
    );
  });
});

test("a failed staging slot does not invalidate an earlier verified sibling", (t) => {
  exercise(t, ({ assert, prepare, verify, fs, first, second, base, join }) => {
    const batch = prepare([first, second]);
    assert.equal(batch.first(), "removed");
    assert.equal(verify(first), "verified");
    const { mkdirSync } = fs;
    let interrupted = false;
    fs.mkdirSync = (path, options) => {
      if (String(path).endsWith("/slot")) {
        interrupted = true;
        throw Object.assign(new Error("No space"), { code: "ENOSPC" });
      }
      return mkdirSync(path, options);
    };
    process.getBuiltinModule("node:module").syncBuiltinESMExports();
    const status = batch.next();
    assert.ok(interrupted);
    assert.equal(verify(first), "verified");
    assert.equal(status, "unverified");
    assert.equal(fs.readFileSync(join(second, "app.js"), "utf8"), "tracked");
    assert.ok(
      !fs.readdirSync(base).some((n) => n.startsWith(".storagebar-worktree-")),
    );
  });
});

test("a late failure belongs to the affected checkout even with stray recovery contents", (t) => {
  exercise(t, ({ assert, prepare, verify, fs, join, first, second, base }) => {
    const batch = prepare([first, second]);
    assert.equal(batch.first(), "removed");
    assert.equal(verify(first), "verified");
    const script = `#!/bin/sh
for stage in "$HOME"/.storagebar-worktree-*; do
  if [ -d "$stage/recovery" ] && [ ! -d "$stage/recovery/second project" ] && [ ! -f "$HOME/triggered" ]; then
    touch "$HOME/repo"
    touch "$HOME/triggered"
  fi
done
exec /usr/bin/git "$@"
`;
    fs.writeFileSync(join(base, "git"), script, { mode: 0o700 });
    assert.equal(batch.next(), "unverified");
    assert.ok(fs.existsSync(join(base, "triggered")));
    assert.equal(verify(second), "unverified");
    assert.equal(verify(first), "verified");
    const name = fs
      .readdirSync(base)
      .find((n) => n.startsWith(".storagebar-worktree-"));
    const root = join(base, name);
    assert.deepEqual(fs.readdirSync(join(root, "recovery")), []);
    const stray = join(root, "recovery", "unexpected");
    const loose = join(root, "recovery", "late.txt");
    fs.writeFileSync(loose, "new data");
    assert.equal(verify(second), "unverified");
    assert.equal(verify(first), "verified");
    fs.mkdirSync(stray);
    assert.equal(verify(second), "unverified");
    assert.equal(verify(first), "verified");
    assert.equal(fs.readFileSync(loose, "utf8"), "new data");
    fs.unlinkSync(loose);
    assert.equal(verify(second), "unverified");
    assert.equal(verify(first), "verified");
    fs.writeFileSync(join(root, "slot"), "foreign");
    assert.equal(verify(first), "unverified");
    assert.equal(verify(second), "unverified");
    fs.rmdirSync(stray);
    assert.equal(verify(first), "unverified");
    assert.equal(verify(second), "unverified");
  });
});
