import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import process from "node:process";
import { test } from "node:test";
import { URL } from "node:url";
import { fixture } from "./cache-fixture.mjs";

function exercise(t, run, remaining) {
  const f = fixture(t, "separate");
  const module = new URL(
    "../dist/maintenance/pilot-bridge.js",
    import.meta.url,
  );
  const script = `
    import { pilotBridge } from ${JSON.stringify(module.href)};
    import assert from 'node:assert/strict';
    import { createHash,randomUUID } from 'node:crypto';
    import fs from 'node:fs';
    import { join } from 'node:path';
    const targets=JSON.parse(fs.readFileSync(0,'utf8'));
    const directory=join(process.env.HOME,'claims');
    fs.mkdirSync(directory,{mode:0o700});
    const registration='storagebar-cache-batches-v1 fixture\\n';
    fs.writeFileSync(join(directory,'cache-batches.pin'),registration,{mode:0o600});
    const send=pilotBridge(directory,registration,process.ppid);
    const scan=()=>JSON.parse(send(JSON.stringify({operation:"scan",requestID:randomUUID()}))).token;
    const prepare=(targets,id=randomUUID())=>{
      const token=scan();
      const request={operation:"perform", requestID:randomUUID(), targets, token, id, index:0};
      const line=JSON.stringify(request);
      const path=join(directory,'cache-batch-'+id.toLowerCase()+'.used');
      const digest=createHash('sha256').update(line).digest('hex');
      fs.writeFileSync(path,digest,{mode:0o600,flag:'wx'});
      return {request,path,first:()=>JSON.parse(send(line)).status,second: (fields={})=>
        JSON.parse(send(JSON.stringify({...request,index:1,requestID:randomUUID(),...fields}))).status};
    };
    (${run})({targets,prepare,assert,fs,scan});
  `;
  execFileSync(process.execPath, ["--input-type=module", "--eval", script], {
    env: f.env,
    input: JSON.stringify(f.targets),
    timeout: 30000,
    stdio: ["pipe", "pipe", "pipe"],
  });
  for (const [i, target] of f.targets.entries()) {
    assert.equal(existsSync(target), remaining.includes(i));
    if (remaining.includes(i))
      assert.equal(
        readFileSync(join(target, "generated"), "utf8"),
        "disposable",
      );
  }
}

test("two new observations and two approvals can clean distinct caches", (t) => {
  exercise(
    t,
    ({ targets, prepare, assert }) => {
      const first = prepare([targets[0]]);
      assert.equal(first.first(), "removed");
      assert.throws(() => prepare([targets[1]], first.request.id), {
        code: "EEXIST",
      });
      const second = prepare([targets[1]]);
      assert.equal(second.first(), "removed");
      assert.throws(() => first.first());
    },
    [],
  );
});

test("one claim verifies both ordered steps exactly once", (t) => {
  exercise(
    t,
    ({ targets, prepare, assert }) => {
      const batch = prepare(targets);
      assert.equal(batch.first(), "removed");
      assert.equal(batch.second(), "removed");
      assert.throws(() => batch.second());
    },
    [],
  );
});

for (const failure of ["rescan", "reorder", "revoked", "new id"]) {
  test("a second step cannot survive " + failure, (t) => {
    exercise(
      t,
      `({targets,prepare,assert,fs,scan})=>{
    const batch=prepare(targets);
    assert.equal(batch.first(),"removed");
    const change=${JSON.stringify(failure)};
    if(change==='rescan') scan();
    if(change==='revoked') fs.unlinkSync(batch.path);
    const edit=change==='reorder'?{targets:[...targets].reverse()}:change==='new id'?{id:randomUUID()}:{};
    assert.throws(()=>batch.second(edit));
  }`,
      [1],
    );
  });
}
