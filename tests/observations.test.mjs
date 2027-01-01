import test from "node:test";
import assert from "node:assert/strict";
import {spawnSync} from "node:child_process";
import {createHash} from "node:crypto";
import {mkdtempSync,readFileSync,rmSync,writeFileSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {fileURLToPath} from "node:url";

const cli = fileURLToPath(new URL("../observations.mjs",import.meta.url));
const fixture = readFileSync(new URL("../docs/telegraf.json",import.meta.url));
const sha = bytes=>createHash("sha256").update(bytes).digest("hex");

function run(code,...args) {
  const result = spawnSync(process.execPath,[cli,...args],{encoding:"utf8"});
  assert.equal(result.status,code,result.stderr || result.stdout);
  if (code===2) {
    assert.equal(result.stdout,"");
    assert.ok(result.stderr);
  }
  for (const c of JSON.parse(fixture).cases)
    for (const frame of [c.request,c.reply]) assert.ok(!(result.stdout + result.stderr).includes(frame));
  return result.stdout;
}

function setup(t,edit) {
  const dir = mkdtempSync(join(tmpdir(),"modbus-observations-"));
  t.after(()=>rmSync(dir,{recursive:true,force:true}));
  const suite = join(dir,"suite.json");
  const actual = join(dir,"actual.json");
  const source = JSON.parse(fixture);
  edit?.(source.cases);
  const bytes = edit ? JSON.stringify(source) : fixture;
  writeFileSync(suite,bytes);
  const observations = {
    schema:"modbus-observations/1",suiteSha256:sha(bytes),run:"Run A",
    readings:source.cases.map(({id,unit,expected})=>({id,unit,value:expected}))
  };
  const save = ()=>writeFileSync(actual,JSON.stringify(observations));
  save();
  return {dir,suite,actual,observations,save};
}

test("template binds the exact file and starts with five missing observations",t=>{
  const {suite,actual,observations} = setup(t);
  const output = run(0,suite,"--template");
  const template = JSON.parse(output);
  assert.equal(template.suiteSha256,sha(fixture));
  assert.equal(template.schema,observations.schema);
  assert.deepEqual(template.readings,observations.readings.map(r=>({...r,value:null})));
  writeFileSync(actual,output);
  const report = JSON.parse(run(1,suite,actual,"--json"));
  assert.equal(report.status,"HOLD");
  assert.equal(report.summary.missing,5);
  assert.match(run(1,suite,actual,"--junit"),/tests="5" failures="5"/);
});

test("complete run passes in every format regardless of reading order",t=>{
  const {suite,actual,observations,save} = setup(t);
  observations.readings.reverse();
  save();
  assert.match(run(0,suite,actual),/^PASS .*5\/5 passed/);
  const report = JSON.parse(run(0,suite,actual,"--json"));
  assert.equal(report.status,"PASS");
  assert.equal(report.summary.passed,5);
  const xml = run(0,suite,actual,"--junit");
  assert.match(xml,/tests="5" failures="0"/);
  assert.ok(xml.includes(sha(fixture)));
  assert.doesNotMatch(xml,/<failure/);
});

test("value and unit failures reach CI with XML-safe labels and details",t=>{
  const {suite,actual,observations,save} = setup(t,cases=>{
    cases[0].name = "A < B & C 🧪";
  });
  observations.run = 'Run "A" & <B>';
  observations.readings[0].value = 0;
  observations.readings[1].unit = "A'&<B>";
  save();
  assert.match(run(1,suite,actual),/^FAIL .*2 failed/);
  const xml = run(1,suite,actual,"--junit");
  assert.match(xml,/tests="5" failures="2"/);
  assert.match(xml,/Run &quot;A&quot; &amp; &lt;B&gt;/);
  assert.match(xml,/A &lt; B &amp; C 🧪/);
  assert.match(xml,/A&apos;&amp;&lt;B&gt;/);
  assert.equal(xml.match(/<failure /g).length,2);
});

test("invalid XML characters are rejected without emitting partial XML",t=>{
  const {suite,actual,observations,save} = setup(t);
  for (const bad of ["\uFFFF","\uD800","\u0001"]) {
    observations.run = "Run " + bad;
    save();
    run(2,suite,actual,"--junit");
  }
});

test("missing and extra IDs both fail JUnit even if reading count matches",t=>{
  const {suite,actual,observations,save} = setup(t);
  observations.readings[0].id = "unlisted";
  save();
  assert.match(run(1,suite,actual),/^HOLD .*1 missing .*1 extra/);
  const xml = run(1,suite,actual,"--junit");
  assert.match(xml,/tests="6" failures="2"/);
  for (const status of ["MISSING","EXTRA"]) assert.ok(xml.includes('type="'+status+'"'));
});

test("failed reference blocks the template and prevents a green report",t=>{
  const {suite,actual} = setup(t,cases=>{cases[0].expected = 1;});
  assert.equal(run(1,suite,"--template"),"");
  assert.match(run(1,suite,actual),/^HOLD .*1 blocked/);
  assert.match(run(1,suite,actual,"--junit"),/<failure type="BLOCKED"/);
});

test("bad usage, duplicate IDs, changed suite bytes and invalid files produce no report",t=>{
  const {dir,suite,actual,observations,save} = setup(t);
  for (const args of [[],[suite],[suite,"--json"],[suite,"--template","--json"],[suite,actual,"--other"],[suite,actual,"--json","--junit"]])
    run(2,...args);
  run(2,dir,"--template");
  run(2,suite,dir);
  writeFileSync(suite,fixture.toString()+"\n");
  run(2,suite,actual,"--junit");
  writeFileSync(suite,fixture);
  observations.readings.push(observations.readings[0]);
  save();
  run(2,suite,actual,"--json");
  const invalidUtf8 = Buffer.from(JSON.stringify({...observations,readings:[]}));
  invalidUtf8[invalidUtf8.indexOf("Run A")] = 255;
  for (const bytes of ["{",invalidUtf8,Buffer.alloc(4*1024*1024+1,32)]) {
    writeFileSync(actual,bytes);
    run(2,suite,actual);
  }
});

test("same run label, different input fingerprints, with review warnings in CI",t=>{
  const {suite,actual}=setup(t,cases=>{
    cases[0].reply="000200000009010406000000008913";
    cases[0].expected=0;
  });
  const report=JSON.parse(run(0,suite,actual,"--json"));
  const hash=sha(readFileSync(actual));
  assert.equal(report.observationsSha256,hash);
  assert.equal(report.summary.warnings,1);
  assert.match(run(0,suite,actual),/REVIEW p001 · All data bytes/);
  const xml=run(0,suite,actual,"--junit");
  assert.ok(xml.includes(hash));
  assert.match(xml,/<system-out>All data bytes/);
  writeFileSync(actual,readFileSync(actual,"utf8")+"\n");
  assert.notEqual(JSON.parse(run(0,suite,actual,"--json")).observationsSha256,hash);
});
