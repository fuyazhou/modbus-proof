import test from "node:test";
import assert from "node:assert/strict";
import proof from "../docs/core.js";
import suite from "../docs/manuals.js";
const check=c=>proof.run({version:1,name:"Test",cases:[c]}).results[0];

test("published requests and replies retain their CRCs and engineering values",()=>{
  const report=proof.run(suite);
  assert.equal(report.passed,10);
  assert.deepEqual(report.results.map(r=>r.value),[-10.1,65.8,1000,7,16,23,21.92,37.31,590,100]);
  assert.deepEqual(report.results.map(r=>r.raw),[-101,658,1000,7,16,23,2192,3731,590,100]);
  assert.equal(new Set(suite.cases.map(c=>c.request)).size,4);
  assert.equal(new Set(suite.cases.map(c=>c.reply)).size,4);
  for (const c of suite.cases) {
    assert(!check({...c,order:c.order==="AB"?"BA":"CDAB"}).pass,c.id);
    for (const field of ["request","reply"]) {
      const bytes=proof.bytes(c[field]);
      for (let i=0;i<8*bytes.length;i++) {
        const mutated=bytes.slice();
        mutated[i>>3]^=1<<(i%8);
        const res=check({...c,[field]:Buffer.from(mutated).toString("hex")});
        assert(!res.pass && !("value" in res) && res.errors.some(s=>s.includes("CRC")),c.id);
      }
    }
  }
});
test("0x-prefixed bytes must be complete and consistent",()=>{
  const c=suite.cases[0];
  const prefix=s=>s.split(" ").map(x=>"0x"+x).join("\n");
  assert(check({...c,request:prefix(c.request),reply:prefix(c.reply)}).pass);
  for(const bad of ["0x1","01 0x02","0x01 02","0x0102","0x01,0x02","0x0z","0x01 0x02;","0x0001"])
    assert.deepEqual(proof.bytes(bad),[]);
});
test("small negative float32 falls below zero even when the rounded difference is one",()=>{
  const c={...suite.cases.at(-1),start:0,address:0,expected:1,tolerance:1,
    request:"01 03 00 00 00 02 C4 0B",reply:"01 03 04 A4 00 00 00 D9 03"};
  const r=check(c);
  assert(!r.pass && r.raw<0 && r.delta===1);
  assert.match(r.exactDelta,/^1\.0+[1-9]/);
  const a=check({...c,reply:"01 03 04 80 00 42 48 E3 65"});
  assert(!a.pass);
  assert.match(a.warning,/Subnormal/);
  const b=check({...c,reply:proof.frame([1,3,4,0,0,0,0])});
  assert(b.pass);
  assert.match(b.warning,/zero/);
});
test("decimal inputs that would silently round during JSON import are rejected",()=>{
  const json=JSON.stringify(suite);
  for (const bad of ["-10.100000000000000001","9007199254740993","4e-324","1e999"])
    assert.throws(()=>proof.parse(json.replace("-10.1",bad)),/precision loss|overflow/);
  const c={...suite.cases[0],type:"uint16"};
  assert.equal(check(c).value,6543.5);
  assert(!check(c).pass);
});
