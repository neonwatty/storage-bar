import process from "node:process";
import { test } from "node:test";
import { exercise } from "./worktree-harness.mjs";

function bind(path) {
  const row = [
    "f".repeat(64),
    "/test",
    "running",
    "",
    {},
    [{ Type: "bind", Source: "%s" }],
    "no",
    0,
    "sha256:" + "a".repeat(64),
  ];
  return `printf '${row.map((value) => JSON.stringify(value)).join("\\t")}\\n' "${path}" > "$HOME/bind"`;
}

const revokePublication =
  '/usr/bin/git -C "$HOME/repo" update-ref -d refs/remotes/origin/main';
const changes = {
  "fresh registration directory timestamp":
    'touch "$HOME/repo/.git/worktrees/fixture"',
  "future registration directory timestamp":
    'touch -t 209901010000 "$HOME/repo/.git/worktrees/fixture"',
  "fresh checkout root timestamp": 'touch "$9"',
  "future checkout root timestamp": 'touch -t 209901010000 "$9"',
  "backdated Git marker timestamp": 'touch -t 200001010000 "$9/.git"',
  "backdated Git backpointer timestamp":
    'touch -t 200001010000 "$HOME/repo/.git/worktrees/fixture/gitdir"',
  "future Git marker timestamp": 'touch -t 209901010000 "$9/.git"',
  "future Git backpointer timestamp":
    'touch -t 209901010000 "$HOME/repo/.git/worktrees/fixture/gitdir"',
  "original path mount": bind("$HOME/fixture"),
  "parent mount": bind("$HOME"),
  "staging mount": bind("$stage"),
  "staged descendant mount": bind("$9/.next"),
  "engine switch": `sed 's/fixture-engine/changed-engine/' "$HOME/docker" > "$HOME/other-engine"
    chmod 700 "$HOME/other-engine"
    mv "$HOME/other-engine" "$HOME/docker"`,
  "process in staging": `printf '#!/bin/sh\\necho "n%s"\\n' "$9/app.js" > "$HOME/lsof"`,
  "missing chat evidence": 'mv "$HOME/.codex" "$HOME/unavailable"',
  "active job": `mkdir "$HOME/.codex/automations/resumed"
    printf 'status = "ACTIVE"\\ncwd = "%s"\\n' "$HOME/fixture" > "$HOME/.codex/automations/resumed/automation.toml"`,
  "loss of publication": revokePublication,
  "missing policy": 'mv "$HOME/.config" "$HOME/saved-config"',
  "revoked approval": 'mv "$HOME/claims"/cache-batch-*.used "$HOME/revoked"',
};

function holdAfterChange(t, name, script) {
  exercise(
    t,
    `({ assert, fs, git, base, first, second, project, join, registered, prepare }) => {
    const batch = prepare([first]);
    fs.writeFileSync(join(base, ${JSON.stringify(name)}), ${JSON.stringify(script)}, { mode: 0o700 });
    assert.equal(batch.first(), "held");
    assert.ok(fs.existsSync(join(base, "triggered")));
    assert.deepEqual(registered(), [project, first, second]);
    assert.equal(git("-C", first, "symbolic-ref", "HEAD"), "refs/heads/fixture");
    assert.equal(fs.readFileSync(join(first, ".next/generated"), "utf8"), "disposable");
    assert.equal(fs.readFileSync(join(first, "app.js"), "utf8"), "tracked");
    assert.ok(!fs.readdirSync(base).some(name => name.startsWith(".storagebar-worktree-")));
    assert.throws(batch.first);
  }`,
  );
}

function onMove(change) {
  return `#!/bin/sh
if [ "$5 $6" = "worktree move" ] && [ "$8" = "$HOME/fixture" ]; then
  /usr/bin/git "$@" || exit 1
  stage=$(dirname "$(dirname "$9")")
  ${change}
  touch "$HOME/triggered"
  exit 0
fi
exec /usr/bin/git "$@"
`;
}

for (const [reason, change] of Object.entries(changes)) {
  test("the moved checkout returns intact after " + reason, (t) => {
    holdAfterChange(t, "git", onMove(change));
  });
}

// APFS can also move birthtime backwards. Never restore over an unproven
// identity. Preserve the registered checkout privately for reconciliation.
for (const [name, path] of Object.entries({
  checkout: "$9",
  registration: "$HOME/repo/.git/worktrees/fixture",
})) {
  test(
    "backdating the " + name + " directory preserves the moved data",
    (t) => {
      const wrapper = onMove(`touch -t 200001010000 "${path}"`);
      exercise(
        t,
        `({ assert, fs, base, join, first, second, project, prepare, registered }) => {
      const batch = prepare([first, second]);
      const admin = join(project, ".git/worktrees/fixture");
      const birth = (root) => [root, admin].map(p => fs.statSync(p, { bigint: true }).birthtimeNs).join("/");
      const before = birth(first);
      fs.writeFileSync(join(base, "git"), ${JSON.stringify(wrapper)}, { mode: 0o700 });
      const status = batch.first();
      const checkout = registered().find(p => p !== project && p !== second);
      assert.ok(checkout && fs.existsSync(join(base, "triggered")));
      if (birth(checkout) !== before) {
        assert.equal(status, "unverified");
        assert.equal(batch.next(), "held");
        assert.ok(checkout.startsWith(join(base, ".storagebar-worktree-")));
      } else {
        assert.equal(status, "held");
        assert.equal(checkout, first);
      }
      assert.equal(fs.readFileSync(join(checkout, ".next/generated"), "utf8"), "disposable");
      assert.equal(fs.readFileSync(join(checkout, "app.js"), "utf8"), "tracked");
    }`,
      );
    },
  );
}

// This callback runs only once Git's registered pathname is shielded.
// The scanner must undo that private transition as well as the initial move.
for (const [reason, change] of Object.entries({
  "a late publication loss": revokePublication,
  "fresh checkout activity": 'touch "$stage/recovery/fixture"',
  "fresh registration activity": 'touch "$HOME/repo/.git/worktrees/fixture"',
  "a new recovery mount": bind("$stage/recovery"),
  "a claim revoked while parked": changes["revoked approval"],
  "a policy lost while parked": changes["missing policy"],
})) {
  test("the parked checkout returns intact after " + reason, (t) => {
    holdAfterChange(
      t,
      "lsof",
      `#!/bin/sh
for stage in "$HOME"/.storagebar-worktree-*; do
  if [ -f "$stage/slot" ] && [ -d "$HOME/repo/.git/worktrees/fixture" ]; then
    ${change}
    touch "$HOME/triggered"
  fi
done
echo n/unrelated
`,
    );
  });
}

test("cache-only removal holds a read-only open during the last Docker inventory", (t) => {
  exercise(t, ({ assert, base, fs, join, output, prepare }) => {
    const batch = prepare([output]);
    const file = join(output, "generated");
    const child = process.getBuiltinModule("node:child_process");
    const { spawnSync } = child;
    let scans = 0;
    let reader;
    // After the fresh plan, keep a real descriptor open through the final
    // system df and its aftermath. This changes no fingerprinted metadata.
    child.spawnSync = (program, args, options) => {
      if (
        program === "docker" &&
        args[2] === "system" &&
        args[3] === "df" &&
        ++scans === 2
      ) {
        reader = fs.openSync(file, "r");
        fs.writeFileSync(
          join(base, "lsof"),
          '#!/bin/sh\necho "n$HOME/fixture/.next/generated"\n',
        );
      }
      return spawnSync(program, args, options);
    };
    process.getBuiltinModule("node:module").syncBuiltinESMExports();
    const result = batch.first();
    assert.equal(scans, 2);
    assert.equal(fs.readFileSync(reader, "utf8"), "disposable");
    fs.closeSync(reader);
    assert.equal(result, "held");
    assert.equal(fs.readFileSync(file, "utf8"), "disposable");
    assert.throws(batch.first);
  });
});

test("a reader during final Git verification preserves recovery and stops the batch", (t) => {
  exercise(t, ({ assert, base, fs, join, first, second, prepare, verify }) => {
    const batch = prepare([first, second]);
    const child = process.getBuiltinModule("node:child_process");
    const { spawnSync } = child;
    let reader;
    let file;
    child.spawnSync = (program, args, options) => {
      if (
        reader === undefined &&
        program === "git" &&
        args.includes("merge-base") &&
        !fs.existsSync(join(base, "repo/.git/worktrees/fixture"))
      ) {
        const stage = fs
          .readdirSync(base)
          .find((name) => name.startsWith(".storagebar-worktree-"));
        file = join(base, stage, "recovery/fixture/app.js");
        reader = fs.openSync(file, "r");
        fs.writeFileSync(
          join(base, "lsof"),
          '#!/bin/sh\necho "n' + file + '"\n',
        );
      }
      return spawnSync(program, args, options);
    };
    process.getBuiltinModule("node:module").syncBuiltinESMExports();
    const result = batch.first();
    assert.equal(fs.readFileSync(reader, "utf8"), "tracked");
    fs.closeSync(reader);
    assert.equal(result, "unverified");
    assert.equal(batch.next(), "held");
    assert.equal(fs.readFileSync(file, "utf8"), "tracked");
    assert.equal(verify(first), "unverified");
    assert.equal(fs.readFileSync(join(second, "app.js"), "utf8"), "tracked");
  });
});
