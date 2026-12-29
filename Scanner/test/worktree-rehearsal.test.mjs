import { test } from "node:test";
import { exercise } from "./worktree-harness.mjs";

test("one claim removes only the reviewed checkout, preserves its branch and refreshes survivors", (t) => {
  exercise(
    t,
    ({
      assert,
      project,
      first,
      second,
      fs,
      git,
      join,
      registered,
      prepare,
      scan,
    }) => {
      const batch = prepare([first]);
      const head = git("rev-parse", "refs/heads/fixture");
      assert.equal(batch.report.worktreeRehearsal, true);
      assert.match(batch.report.activity.interpretation, /worktrees 7d$/);
      assert.equal(batch.first(), "removed");
      assert.equal(fs.existsSync(first), false);
      assert.deepEqual(registered(), [project, second]);
      assert.equal(git("rev-parse", "refs/heads/fixture"), head);
      assert.equal(
        fs.readFileSync(join(second, ".next-local/generated"), "utf8"),
        "disposable",
      );
      assert.equal(fs.readFileSync(join(project, "app.js"), "utf8"), "tracked");
      const ready = scan().report.entries.filter(
        (row) => row.decision === "candidate",
      );
      assert.deepEqual(
        ready.map((row) => row.target),
        [second, join(second, ".next-local")],
      );
      assert.throws(() => prepare([second], batch.id), { code: "EEXIST" });
      assert.equal(prepare([second]).first(), "removed");
      assert.deepEqual(registered(), [project]);
      assert.equal(git("rev-parse", "refs/heads/sibling"), head);
      assert.throws(batch.first);
    },
  );
});

test("cache-only and whole-checkout attempts share one ordered claim without overlap", (t) => {
  exercise(
    t,
    ({
      assert,
      project,
      first,
      second,
      output,
      fs,
      git,
      join,
      registered,
      prepare,
    }) => {
      const batch = prepare([output, second]);
      assert.equal(batch.first(), "removed");
      assert.ok(!fs.existsSync(output));
      assert.equal(fs.readFileSync(join(first, "app.js"), "utf8"), "tracked");
      assert.deepEqual(registered(), [project, first, second]);
      assert.equal(batch.next(), "removed");
      assert.deepEqual(registered(), [project, first]);
      assert.equal(
        git("rev-parse", "refs/heads/sibling"),
        git("rev-parse", "HEAD"),
      );
      assert.throws(batch.next);
    },
  );
});

test("reject a covered output twice, a substituted primary, invalid order or a nonfixture caller", (t) => {
  exercise(
    t,
    ({
      assert,
      project,
      first,
      second,
      output,
      fs,
      join,
      connect,
      registered,
    }) => {
      for (const targets of [
        [first, output],
        [project],
        [first, first],
        [second, first],
      ]) {
        assert.throws(connect().prepare(targets).first);
      }
      const ordinary = connect(false).prepare([first]);
      assert.ok(!ordinary.report.worktreeRehearsal);
      assert.throws(ordinary.first);
      assert.deepEqual(registered(), [project, first, second]);
      assert.equal(
        fs.readFileSync(join(output, "generated"), "utf8"),
        "disposable",
      );
    },
  );
});

test("revoked claims and expired observations never dispatch", (t) => {
  exercise(
    t,
    ({ assert, project, first, second, fs, prepare, connect, registered }) => {
      const revoked = prepare([first]);
      fs.unlinkSync(revoked.claim);
      assert.throws(revoked.first);
      const stale = connect().prepare([first]);
      const time = Date.parse(stale.report.observedAt);
      Date.now = () => time + 86_400_001;
      assert.throws(stale.first);
      assert.deepEqual(registered(), [project, first, second]);
    },
  );
});

const changed = {
  "new source edit"({ first, fs, join }) {
    fs.writeFileSync(join(first, "app.js"), "uncommitted");
  },
  "locked checkout"({ first, git }) {
    git("worktree", "lock", "--", first);
  },
  "unpublished commit"({ first, git }) {
    git("-C", first, "commit", "--allow-empty", "-m", "local only");
  },
  "lost publication evidence"({ git }) {
    git("update-ref", "-d", "refs/remotes/origin/main");
  },
  "replacement root"({ first, base, fs, join }) {
    const original = join(base, "saved");
    fs.renameSync(first, original);
    fs.cpSync(original, first, { recursive: true, preserveTimestamps: true });
  },
  "same-commit branch change"({ first, git }) {
    git("-C", first, "switch", "-c", "other");
  },
  "recent build"({ output, fs, join }) {
    fs.writeFileSync(join(output, "BUILD_ID"), "restarted");
  },
  "missing process inventory"({ base, fs, join }) {
    fs.writeFileSync(join(base, "lsof"), "#!/bin/sh\nexit 1\n");
  },
  "active process"({ base, fs, join }) {
    fs.writeFileSync(
      join(base, "lsof"),
      '#!/bin/sh\necho "n$HOME/fixture/app.js"\n',
    );
  },
  "missing chat inventory"({ base, fs, join }) {
    fs.renameSync(join(base, ".codex"), join(base, "unavailable"));
  },
  "overlapping bind"({ first, base, fs, join }) {
    const row = [
      "f".repeat(64),
      "/test",
      "running",
      "",
      {},
      [{ Type: "bind", Source: first }],
      "no",
      0,
      "sha256:" + "a".repeat(64),
    ];
    fs.writeFileSync(
      join(base, "bind"),
      row.map((v) => JSON.stringify(v)).join("\t") + "\n",
    );
  },
};

for (const [reason, change] of Object.entries(changed)) {
  test("hold a reviewed checkout after " + reason, (t) => {
    exercise(
      t,
      `(f) => {
      const { assert, project, first, second, output, fs, join, registered, prepare } = f;
      const batch = prepare([first]);
      const change = ({${change}})[${JSON.stringify(reason)}];
      change(f);
      assert.equal(batch.first(), "held");
      assert.throws(batch.first);
      assert.deepEqual(registered(), [project, first, second]);
      assert.equal(fs.readFileSync(join(output, "generated"), "utf8"), "disposable");
      assert.ok(fs.existsSync(join(second, "app.js")));
    }`,
    );
  });
}

test("a changed second checkout stays held after a successful first removal", (t) => {
  exercise(
    t,
    ({ assert, project, first, second, fs, join, registered, prepare }) => {
      const batch = prepare([first, second]);
      assert.equal(batch.first(), "removed");
      fs.writeFileSync(join(second, "app.js"), "new source");
      assert.equal(batch.next(), "held");
      assert.deepEqual(registered(), [project, second]);
      assert.equal(
        fs.readFileSync(join(second, "app.js"), "utf8"),
        "new source",
      );
      assert.ok(!fs.existsSync(first));
    },
  );
});
