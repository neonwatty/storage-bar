import { test } from "node:test";
import { exercise } from "./worktree-harness.mjs";

for (const [name, change] of Object.entries({
  "checkout root": 'touch "$stage/recovery/fixture"',
  "published branch":
    '/usr/bin/git -C "$HOME/repo" update-ref -d refs/remotes/origin/main',
  "local branch":
    '/usr/bin/git -C "$HOME/repo" update-ref -d refs/heads/fixture',
  "sibling root": 'touch "$HOME/second project"',
  "parked mode":
    'chmod g+r "$stage/recovery/fixture" && chmod g-r "$stage/recovery/fixture"',
  "sibling marker": 'echo "gitdir: /missing" > "$HOME/second project/.git"',
  "nested directory": 'touch "$stage/recovery/fixture/.next"',
})) {
  test(
    "keep the parked checkout when final activity inventory changes the " +
      name,
    (t) => {
      const script = `#!/bin/sh
if [ ! -d "$HOME/repo/.git/worktrees/fixture" ]; then
  echo call >> "$HOME/post-remove"
  if [ "$(wc -l < "$HOME/post-remove")" -eq 3 ]; then
    for stage in "$HOME"/.storagebar-worktree-*; do
      ${change} || exit 1
      touch "$HOME/changed"
    done
  fi
fi
echo n/unrelated
`;
      exercise(
        t,
        `({assert,fs,base,first,second,join,prepare})=>{
    const batch=prepare([first,second]);
    fs.writeFileSync(join(base,"lsof"),${JSON.stringify(script)});
    const result=batch.first();
    assert.ok(fs.existsSync(join(base,"changed")));
    assert.equal(result,"unverified");
    assert.equal(batch.next(),"held");
    const stage=fs.readdirSync(base).find(n=>n.startsWith(".storagebar-worktree-"));
    assert.ok(stage);
    const dir=join(base,stage,"recovery","fixture");
    assert.equal(fs.readFileSync(join(dir,"app.js"),"utf8"),"tracked");
    assert.equal(fs.readFileSync(join(dir,".next/generated"),"utf8"),"disposable");
    }`,
      );
    },
  );
}

for (const code of [1, 0]) {
  test(
    "a no-effect move cannot shadow a verified sibling, exit " + code,
    (t) => {
      exercise(
        t,
        `({ assert, prepare, first, second, verify, base, fs, join }) => {
    const batch = prepare([first, second]);
    assert.equal(batch.first(), "removed");
    assert.equal(verify(first), "verified");
    fs.writeFileSync(
      join(base, "git"),
      \`#!/bin/sh
if [ "$5 $6" = "worktree move" ]; then
  touch "$HOME/rejected"
  exit ${code}
fi
exec /usr/bin/git "$@"
\`,
      { mode: 0o700 },
    );
    assert.equal(batch.next(), "unverified");
    assert.ok(fs.existsSync(join(base, "rejected")));
    assert.equal(verify(first), "verified");
    assert.equal(fs.readFileSync(join(second, "app.js"), "utf8"), "tracked");
    assert.ok(
      !fs.readdirSync(base).some((n) => n.startsWith(".storagebar-worktree-")),
    );
  }`,
      );
    },
  );
}

test("lost publication during the last Git inventory after the last unlink cannot produce a success receipt", (t) => {
  exercise(t, ({ assert, base, fs, first, second, join, prepare, verify }) => {
    const batch = prepare([first, second]);
    const script = `#!/bin/sh
for stage in "$HOME"/.storagebar-worktree-*; do
  if [ "$5 $6" = "rev-parse --show-toplevel" ] && [ -d "$stage/recovery" ] && [ ! -d "$stage/recovery/fixture" ] && [ ! -f "$HOME/triggered" ]; then
    /usr/bin/git -C "$HOME/repo" update-ref -d refs/remotes/origin/main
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

for (const fault of ["failed command", "failed proof"]) {
  test(
    "a completed rollback leaves sibling verification intact after " + fault,
    (t) => {
      const failure =
        fault === "failed command"
          ? "exit 1"
          : 'echo changed >> "$HOME/second project/app.js"';
      const script = `#!/bin/sh
if [ "$5 $6" = "worktree move" ]; then
  /usr/bin/git "$@" || exit 2
  if [ "$8" = "$HOME/second project" ]; then
    touch "$9"
  else
    touch "$HOME/rolled-back"
    ${failure}
  fi
  exit 0
fi
exec /usr/bin/git "$@"
`;
      exercise(
        t,
        `({ assert, prepare, first, second, verify, base, fs, join }) => {
    const batch = prepare([first, second]);
    assert.equal(batch.first(), "removed");
    assert.equal(verify(first), "verified");
    fs.writeFileSync(join(base, "git"), ${JSON.stringify(script)}, {mode: 0o700});
    assert.equal(batch.next(), "unverified");
    assert.ok(fs.existsSync(join(base, "rolled-back")));
    assert.equal(verify(first), "verified");
    assert.equal(fs.readFileSync(join(second, "app.js"), "utf8"), ${JSON.stringify(fault === "failed command" ? "tracked" : "trackedchanged\n")});
    assert.ok(!fs.readdirSync(base).some(n => n.startsWith(".storagebar-worktree-")));
    }`,
      );
    },
  );
}
