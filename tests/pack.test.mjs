import test from "node:test";
import assert from "node:assert/strict";
import {spawnSync} from "node:child_process";
import {mkdtempSync,rmSync,writeFileSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {fileURLToPath} from "node:url";
import proof from "../docs/core.js";

const point={name:"Voltage",unit:"V",fc:4,address:258,type:"uint16",order:"AB",scale:0.1,raw:"0901",value:230.5,invalid:["FFFF"]};
const tcp={slug:"network",manufacturer:"Demo",model:"Sample",transport:"tcp",point};
const rtu={...tcp,slug:"serial",transport:"rtu"};
function pack(t,devices,...args) {
  const dir=mkdtempSync(join(tmpdir(),"proof-pack-"));
  t.after(()=>rmSync(dir,{recursive:true,force:true}));
  const file=join(dir,"devices.json");
  writeFileSync(file,JSON.stringify(devices));
  return spawnSync(process.execPath,[fileURLToPath(new URL("../pack.mjs",import.meta.url)),file,...args],{encoding:"utf8"});
}
test("pack filters explicit transports and emits replayable mixed suites",t=>{
  const devices=[tcp,{...tcp,transport:"unspecified"},{...tcp,transport:undefined},rtu,{...tcp,point:null}];
  const legacy=pack(t,devices);
  assert.equal(legacy.status,0,legacy.stderr);
  const explicit=pack(t,devices,"--transport","rtu");
  assert.equal(explicit.stdout,legacy.stdout);
  assert.equal(explicit.stderr,legacy.stderr);
  const serial=proof.parse(legacy.stdout).cases;
  assert.equal(serial.length,1);
  assert.equal(serial[0].id,"serial");
  assert.ok(!Object.hasOwn(serial[0],"transport"));

  const network=pack(t,devices,"--transport","tcp");
  assert.equal(network.status,0,network.stderr);
  assert.match(network.stderr,/3 skipped.*1 TCP/);
  const cases=proof.parse(network.stdout).cases;
  assert.equal(cases.length,1);
  assert.deepEqual(cases[0],{...serial[0],id:"network",transport:"tcp",
    request:"00 01 00 00 00 06 01 04 01 02 00 01",reply:"00 01 00 00 00 05 01 04 02 09 01"});
  const all=pack(t,devices,"--transport","all");
  assert.equal(all.status,0,all.stderr);
  const suite=proof.parse(all.stdout);
  assert.deepEqual(suite.cases,[...cases,...serial]);
  assert.equal(proof.run(suite).passed,2);
});
test("pack rejects invalid options, empty selections and inconsistent TCP readings",t=>{
  for (const args of [["--transport"],["--transport","udp"],["--transport","all","extra"],["--other","tcp"]]) {
    const result=pack(t,[rtu],...args);
    assert.equal(result.status,2);
    assert.match(result.stderr,/Usage/);
    assert.equal(result.stdout,"");
  }
  for (const devices of [[rtu],[{...tcp,point:null}],[{...tcp,point:{...point,value:42}}]]) {
    const result=pack(t,devices,"--transport","tcp");
    assert.equal(result.status,2);
    assert.equal(result.stdout,"");
    assert.match(result.stderr,/No eligible cases|Check point bytes/);
  }
});
test("Sunny WebBox inverter sample avoids reserved gateway and plant unit IDs", t=>{
  const result=pack(t,[{...tcp,manufacturer:"SMA",revision:"WEBBOX_MODBUS-TB-EN-19 v1.9"}],"--transport","tcp");
  assert.equal(result.status,0,result.stderr);
  const [c]=proof.parse(result.stdout).cases;
  assert.equal(c.unitId,3);
  for (const key of ["request","reply"]) assert.equal(proof.bytes(c[key])[6],3);
});
test("generated tolerance preserves the inclusive decimal boundary",t=>{
  const p={...point,type:"float32",order:"ABCD",raw:"3F800000",invalid:[],scale:100.0001,value:100};
  const at=pack(t,[{...rtu,point:p}]);
  assert.equal(at.status,0,at.stderr);
  assert.equal(proof.parse(at.stdout).cases[0].tolerance,0.0001);
  assert.equal(pack(t,[{...rtu,point:{...p,scale:100.00010001}}]).status,2);
});
