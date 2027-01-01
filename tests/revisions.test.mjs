import test from "node:test";
import assert from "node:assert/strict";
import {spawnSync} from "node:child_process";
import {createHash} from "node:crypto";
import {symlinkSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {fileURLToPath} from "node:url";
import Gate from "../docs/observations.js";
import {compareRuns} from "../revisions.mjs";

const cli = fileURLToPath(new URL("../revisions.mjs", import.meta.url));
const fixture = readFileSync(new URL("../docs/telegraf.json", import.meta.url));
const encode = value => Buffer.from(JSON.stringify(value));
const sha = bytes => createHash("sha256").update(bytes).digest("hex");

function runs(suite = fixture) {
  const readings = JSON.parse(suite).cases.map(({id, unit, expected}) => ({id, unit, value:expected}));
  const before = {schema:"modbus-observations/1", suiteSha256:sha(suite), run:"A", readings};
  return {before, after:{...structuredClone(before), run:"B"}};
}

test("both full reports survive ID matching, reordered readings and unit failures", async () => {
  const {before, after} = runs();
  before.readings[0].unit = "mV";
  after.readings[1].value = 0;
  before.readings[2].value = 0;
  after.readings[2].unit = "V";
  after.readings.reverse();
  const result = await compareRuns(fixture, encode(before), encode(after));
  const base = await Gate.baseline(fixture);
  assert.equal(result.schema, "modbus-revisions/1");
  assert.equal(result.suiteSha256, sha(fixture));
  assert.equal(result.status, "FAIL");
  assert.deepEqual(result.before, await Gate.report(base, encode(before)));
  assert.deepEqual(result.after, await Gate.report(base, encode(after)));
  assert.equal(result.scope, result.after.scope);
  assert.deepEqual(result.changes, ["RECOVERED","REGRESSED","STILL_FAILING","WITHIN","WITHIN"]
    .map((transition, i) => ({id:before.readings[i].id, transition})));
  assert.deepEqual(result.counts, {RECOVERED:1, REGRESSED:1, STILL_FAILING:1, WITHIN:2, UNRESOLVED:0});
});

test("union includes extra IDs once and missing evidence overrides current failures", async () => {
  const {before, after} = runs();
  before.readings.shift();
  after.readings[1].value = null;
  after.readings[2].value = 0;
  const extra = id => ({id, value:0, unit:"V"});
  before.readings.push(extra("__proto__"), extra("shared"));
  after.readings.push(extra("shared"), extra("constructor"));
  const result = await compareRuns(fixture, encode(before), encode(after));
  assert.equal(result.status, "HOLD");
  assert.equal(result.counts.REGRESSED, 1);
  assert.equal(result.counts.UNRESOLVED, 5);
  assert.deepEqual(result.changes.filter(c => c.transition === "UNRESOLVED").map(c => c.id),
    ["p001","p002","__proto__","shared","constructor"]);
});

test("warnings alone hold two passing runs, blocked reference also holds", async () => {
  const source = JSON.parse(fixture);
  source.cases[0].reply = "000200000009010406000000008913";
  source.cases[0].expected = 0;
  for (const blocked of [false, true]) {
    if (blocked) source.cases[1].expected = 1;
    const suite = encode(source);
    const {before, after} = runs(suite);
    const result = await compareRuns(suite, encode(before), encode(after));
    assert.equal(result.status, "HOLD");
    assert.equal(result.after.status, blocked ? "HOLD" : "PASS");
    assert.equal(result.counts.UNRESOLVED, blocked ? 2 : 1);
    assert.match(result.before.rows[0].warning, /zero/i);
    assert.equal(result.after.summary.blocked, Number(blocked));
  }
});

test("inclusive decimal boundary and exact string deltas survive JSON output", async () => {
  const source = JSON.parse(fixture);
  source.cases[0].tolerance = 0.1;
  Object.assign(source.cases[1], {expected:-1e308, tolerance:1e308});
  const suite = encode(source);
  const {before, after} = runs(suite);
  before.readings[0].value = 230.60000000000002;
  after.readings[0].value = 230.6;
  before.readings[1].value = 1e308;
  const result = JSON.parse(JSON.stringify(await compareRuns(suite, encode(before), encode(after))));
  assert.equal(result.before.rows[1].delta, "2" + "0".repeat(308));
  assert.equal(result.after.rows[0].delta, 0.1);
  assert.equal(result.counts.RECOVERED, 2);
  assert.equal(result.status, "PASS");
});

test("module snapshots original bytes and rejects ambiguous or invalid inputs", async () => {
  const {before, after} = runs();
  const first = encode(before), second = encode(after);
  const pending = compareRuns(fixture, first, second);
  second.fill(0);
  assert.equal((await pending).after.observationsSha256, sha(encode(after)));
  for (const bad of [
    first, encode({...after, run:"A", readings:[]}), encode({...after, suiteSha256:sha(encode(JSON.parse(fixture)))}),
    encode({...after, readings:[...after.readings, after.readings[0]]}),
    Buffer.from(encode(after).toString().replace("230.5","230.50000000000001")),
    Buffer.from(encode(after).toString().replace('"run":','"run":"duplicate","run":')),
    Buffer.from([255]), Buffer.alloc(0), Buffer.alloc(4194305), after
  ]) await assert.rejects(compareRuns(fixture, first, bad));
  await assert.rejects(compareRuns(Buffer.concat([fixture, Buffer.from(" ")]), first, encode(after)));
});

test("CLI emits only complete JSON, preserves inputs and redacts invalid input diagnostics", async t => {
  const dir = mkdtempSync(join(tmpdir(), "private-revisions-"));
  t.after(() => rmSync(dir, {recursive:true, force:true}));
  const paths = ["suite","before","after"].map(name => join(dir, name + ".json"));
  function check(code, args = paths) {
    const {status, stdout, stderr} = spawnSync(process.execPath, [cli, ...args], {encoding:"utf8"});
    assert.equal(status, code, stderr);
    if (code === 3) {
      assert.equal(stdout, "");
      assert.ok(stderr);
      assert.ok(!stderr.includes(dir));
      assert.doesNotMatch(stderr, /secret|private-revisions/);
    } else {
      assert.equal(stderr, "");
      return JSON.parse(stdout);
    }
  }
  const {before, after} = runs();
  before.readings[0].value = 0;
  writeFileSync(paths[0], fixture);
  writeFileSync(paths[1], encode(before));
  for (const [code, value] of [[0,230.5],[1,0],[2,null]]) {
    after.readings[0].value = value;
    writeFileSync(paths[2], encode(after));
    assert.deepEqual(check(code), await compareRuns(fixture, encode(before), encode(after)));
    assert.deepEqual(paths.map(path => readFileSync(path)), [fixture, encode(before), encode(after)]);
  }
  for (const args of [[], [...paths,"--json"], [dir,...paths.slice(1)], [...paths.slice(0,2),paths[1]],
    [...paths.slice(0,2), join(dir,"secret")]]) check(3, args);
  for (const bytes of ['{"secret":', Buffer.alloc(4194305), encode({...after,run:"A"})]) {
    writeFileSync(paths[2], bytes);
    check(3);
  }
  writeFileSync(paths[0], encode({...JSON.parse(fixture), secret:true}));
  check(3);
  assert.equal(readdirSync(dir).length, 3);
});

test("display-equivalent run labels are rejected", async ()=>{
  const {before,after}=runs();
  before.run="Unit A";
  for(const label of ["Unit  A"," Unit A","Unit A ","Unit\u00a0A","Ｕnit A"]){
    after.run=label;
    await assert.rejects(compareRuns(fixture,encode(before),encode(after)),/different run labels/);
  }
});

test("CLI reached through a symbolic link never silently succeeds", t=>{
  const dir=mkdtempSync(join(tmpdir(),"proof-link-"));
  t.after(()=>rmSync(dir,{recursive:true,force:true}));
  const alias=join(dir,"comparison.mjs");
  try {symlinkSync(cli,alias)}
  catch(e){if(e.code==="EPERM")return t.skip("Cannot create symlinks");throw e;}
  const output=spawnSync(process.execPath,[alias],{encoding:"utf8"});
  assert.equal(output.status,3);
  assert.match(output.stderr,/Usage/i);
  assert.equal(output.stdout,"");
});

test("the in-browser example exactly matches the reproducible temperature files in both directions", async () => {
  const source = readFileSync(new URL("../docs/revision-example.js", import.meta.url), "utf8");
  const demo = JSON.parse(source.split("const revisionExample = ")[1].trim().slice(0,-1));
  const inputs = ["suite","before","after"].map(n => readFileSync(new URL("../examples/temperature/"+n+".json", import.meta.url)));
  assert.deepEqual(demo, inputs.map(bytes => bytes.toString("utf8")));
  const [suite, before, after] = inputs;
  const forward = await compareRuns(suite, before, after);
  assert.equal(forward.status, "PASS");
  assert.deepEqual(forward.changes, [{id:"cold",transition:"RECOVERED"},{id:"warm",transition:"WITHIN"}]);
  const reverse = await compareRuns(suite, after, before);
  assert.equal(reverse.status, "FAIL");
  assert.equal(reverse.counts.REGRESSED, 1);
});
