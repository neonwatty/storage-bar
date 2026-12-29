import { test } from "node:test";
import { exercise } from "./worktree-harness.mjs";

for (const [name, change] of Object.entries({
  "checkout root": 'touch "$stage/recovery/fixture"',
  "published branch":
    '/usr/bin/git -C "$HOME/repo" update-ref -d refs/remotes/origin/main',
  "local branch":
    '/usr/bin/git -C "$HOME/repo" update-ref -d refs/heads/fixture',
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

test("an unsuccessful move with no effect cannot shadow a verified sibling", (t) => {
  exercise(t, ({ assert, prepare, first, second, verify, base, fs, join }) => {
    const batch = prepare([first, second]);
    assert.equal(batch.first(), "removed");
    assert.equal(verify(first), "verified");
    fs.writeFileSync(
      join(base, "git"),
      `#!/bin/sh
if [ "$5 $6" = "worktree move" ]; then
  touch "$HOME/rejected"
  exit 1
fi
exec /usr/bin/git "$@"
`,
      { mode: 0o700 },
    );
    assert.equal(batch.next(), "unverified");
    assert.ok(fs.existsSync(join(base, "rejected")));
    assert.equal(verify(first), "verified");
    assert.equal(fs.readFileSync(join(second, "app.js"), "utf8"), "tracked");
    assert.ok(
      !fs.readdirSync(base).some((n) => n.startsWith(".storagebar-worktree-")),
    );
  });
});
