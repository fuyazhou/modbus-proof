import test from "node:test";
import assert from "node:assert/strict";
import proof from "../docs/core.js";
import block from "../docs/pzem.js";

test("PZEM synthetic six-point block retained across JSON import",()=>{
  const suite=proof.parse(JSON.stringify(block.example()));
  const report=proof.run(suite);
  assert.equal(report.passed,6);
  assert.deepEqual(report.results.map(r=>r.value),[230,2.5,517.5,123456,50,0.9]);
  assert.deepEqual(report.results.map(r=>r.raw),[2300,2500,5175,123456,500,90]);
  assert.equal(report.results[3].wire,"E2 40 00 01");
  assert.equal(new Set(suite.cases.map(c=>c.reply)).size,1);
  for (const c of suite.cases.filter(c=>c.type==="uint32")) c.order="ABCD";
  assert.equal(proof.run(suite).failed,3);
});
test("PZEM supplied references are separate from frame interpretation",()=>{
  const {request,reply}=block.example().cases[0];
  const other=block.build(7,request,reply,[230,2.5,517.5,123456,50,0.91]);
  const report=proof.run(other);
  assert.equal(report.passed,5);
  assert.match(report.results[5].errors.join(),/outside tolerance/);
  for(const c of other.cases)c.reply=reply.slice(0,-2)+"00";
  assert.ok(proof.run(other).results.every(r=>!r.pass&&r.value===undefined&&r.errors.join().includes("CRC")));
});
