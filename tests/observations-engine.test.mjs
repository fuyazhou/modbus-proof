import test from "node:test";
import assert from "node:assert/strict";
import Gate from "../docs/observations.js";

const point = {
  id:"voltage",name:"Voltage",unit:"V",unitId:1,fc:3,start:0,count:1,address:0,
  type:"uint16",order:"AB",scale:0.1,expected:0.3,tolerance:0,
  request:"01 03 00 00 00 01 84 0A",reply:"01 03 02 00 03 F8 45"
};
const encode = obj => Buffer.from(JSON.stringify(obj));
const suite = (...cases) => encode({version:1,name:"RTU check",cases:cases.map(c=>({...point,...c}))});
const reading = (value,id=point.id,unit=point.unit) => ({id,unit,value});
const compare = (base,...readings) => Gate.compare(base,encode({...base.template,readings}));

test("both decimal boundaries are inclusive and adjacent decimals fail",async()=>{
  const base = await Gate.baseline(suite({tolerance:0.1}));
  for (const [value,status] of [[0.2,"PASS"],[0.4,"PASS"],[0.19999999999999998,"FAIL"],[0.4000000000000001,"FAIL"]]) {
    const report = compare(base,reading(value));
    assert.equal(report.status,status,String(value));
    assert.equal(report.rows[0].status,status);
    if (status==="PASS") assert.equal(report.rows[0].delta,0.1);
  }
});

test("compare against the declared target, without applying scale or tolerance twice",async()=>{
  // Replay yields 0.3 at the upper boundary. Only [0.1,0.3] is admissible.
  const base = await Gate.baseline(suite({expected:0.2,tolerance:0.1}));
  assert.equal(compare(base,reading(0.1)).status,"PASS");
  assert.equal(compare(base,reading(0.4)).status,"FAIL");
  assert.equal(compare(base,reading(3)).status,"FAIL");
});

test("a rounded or overflowing difference cannot conceal a mismatch in JSON",async()=>{
  const one = await Gate.baseline(suite({expected:1,tolerance:1}));
  const small = compare(one,reading(-1e-30));
  assert.equal(small.status,"FAIL");
  assert.equal(small.rows[0].delta,"1."+"0".repeat(29)+"1");
  const huge = await Gate.baseline(suite({expected:1e308,tolerance:1e308}));
  const report = JSON.parse(JSON.stringify(compare(huge,reading(-1e308))));
  assert.equal(report.status,"FAIL");
  assert.equal(report.rows[0].delta,"2"+"0".repeat(308));
});

test("reject ambiguous, lossy and coerced readings before comparing",async()=>{
  const base = await Gate.baseline(suite({}));
  const source = JSON.stringify({...base.template,readings:[reading(0.3)]});
  for (const token of ["0.30000000000000001","9007199254740993","1e-400","1e400",'"0.3"',"true","[]",
    '0,"va\\u006cue":0.3','0.3,"unexpected":1']) {
    assert.throws(()=>Gate.compare(base,Buffer.from(source.replace("0.3}",token+"}"))),token);
  }
  assert.throws(()=>compare(base,reading(0),reading(0.3)),/duplicate/i);
});

test("a reported target cannot override bad CRC, a sentinel or an inexact baseline product",async()=>{
  const base = await Gate.baseline(suite(
    {id:"crc",reply:"01 03 02 00 03 F8 44"},
    {id:"sentinel",invalid:["0003"]},
    {id:"rounded",scale:3002399751580331,expected:9007199254740992},
    {id:"valid"}
  ));
  const report = compare(base,...base.suite.cases.map(c=>reading(c.expected,c.id)));
  assert.equal(report.status,"HOLD");
  assert.equal(report.summary.blocked,3);
  assert.deepEqual(report.rows.map(r=>r.status),["BLOCKED","BLOCKED","BLOCKED","PASS"]);
  assert.match(report.rows[0].reason,/CRC/);
  assert.match(report.rows[1].reason,/reserved/i);
  assert.match(report.rows[2].reason,/outside tolerance/i);
});

test("IDs are case-sensitive and independent of object prototype keys or reading order",async()=>{
  const base = await Gate.baseline(suite({id:"__proto__"},{id:"constructor"},{id:"A"},{id:"a"}));
  const report = compare(base,reading(null,"a"),reading(0.3,"constructor","v"),
    reading(0.3,"__proto__"),reading(0.3,"toString"));
  assert.equal(report.status,"HOLD");
  assert.deepEqual(report.summary,{total:4,passed:1,failed:1,missing:2,extra:1,blocked:0,warnings:0});
  assert.deepEqual(report.rows.map(r=>[r.id,r.status]),[
    ["__proto__","PASS"],["constructor","FAIL"],["A","MISSING"],["a","MISSING"],["toString","EXTRA"]
  ]);
});

test("zero is present, warning survives replay and a blank template stays incomplete",async()=>{
  const base = await Gate.baseline(suite({reply:"01 03 02 00 00 B8 44",expected:0}));
  const report = compare(base,reading(0));
  assert.equal(report.status,"PASS");
  assert.equal(report.summary.warnings,1);
  assert.match(report.rows[0].warning,/zero/i);
  assert.equal(Gate.compare(base,encode(base.template)).status,"HOLD");
});

test("baseline state cannot be edited or substituted between comparisons",async()=>{
  const bytes = suite({});
  const base = await Gate.baseline(bytes);
  assert.throws(()=>{base.suite.cases[0].tolerance=3;},TypeError);
  assert.throws(()=>{base.reference.results[0].pass=false;},TypeError);
  assert.throws(()=>{base.template.readings[0].value=0.3;},TypeError);
  assert.throws(()=>compare({...base},reading(0.3)));
  const bom = await Gate.baseline(Buffer.concat([Buffer.from([239,187,191]),bytes]));
  assert.notEqual(bom.sha256,base.sha256);
  assert.throws(()=>Gate.compare(bom,encode({...base.template,readings:[reading(0.3)]})),/fingerprint/i);
  assert.equal(compare(base,reading(3)).status,"FAIL");
});
