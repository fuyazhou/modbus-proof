import test from "node:test";
import assert from "node:assert/strict";
import {spawnSync} from "node:child_process";
import {writeFileSync,mkdtempSync,rmSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import proof from "../docs/core.js";
const {run,parse,bytes,frame,word}=proof;
const sample={id:"M1",name:"Voltage",unitId:1,fc:4,start:0,count:2,address:0,type:"float32",order:"ABCD",scale:1,unit:"V",expected:230.5,tolerance:0,
  request:"01 04 00 00 00 02 71 CB",reply:"01 04 04 43 66 80 00 6F DF"};
const suite=(...cases)=>({version:1,name:"Examples",cases});
const inspect=patch=>run(suite({...sample,...patch})).results[0];

test("known CRC and read vectors",()=>{
  assert.equal(frame([1,3,0,0,0,10]),"01 03 00 00 00 0A C5 CD");
  assert.equal(frame([1,4,0,0,0,2]),sample.request);
  assert.equal(inspect({}).value,230.5);
  assert(inspect({request:"01040000000271cb",reply:sample.reply.replaceAll(" ","\n")}).pass);
  assert(inspect({unitId:7,fc:3,start:20,count:1,address:20,type:"int16",order:"AB",scale:0.1,expected:-11.8,tolerance:0.001,request:"07 03 00 14 00 01 C4 68",reply:"07 03 02 FF 8A F0 13"}).pass);
});
for (const [type,canonical,expected] of [
  ["uint16",[0xfe,0xdc],65244],["int16",[0x80,0x00],-32768],
  ["uint32",[0xfe,0xdc,0xba,0x98],4275878552],["int32",[0xff,0xff,0xff,0x80],-128],
  ["float32",[67,102,128,0],230.5]
]) {
  for (const order of canonical.length===4?["ABCD","CDAB","BADC","DCBA"]:["AB","BA"]) {
    test(type+" "+order+" at end of max read",()=>{
      const data=Array.from(order,ch=>canonical["ABCD".indexOf(ch)]);
      const start=65536-125;
      const patch={type,order,expected,start,count:125,address:65536-data.length/2,
        request:frame([1,4,...word(start),0,125]),reply:frame([1,4,250,...new Array(250-data.length).fill(0),...data])};
      assert(inspect(patch).pass);
      assert(!inspect({...patch,address:patch.address-1}).pass);
    });
  }
}
test("strict envelope, required fields, types and range",()=>{
  for (const key of Object.keys(sample)) {
    const c={...sample};delete c[key];
    assert.throws(()=>run(suite(c)));
  }
  for (const patch of [{address:1},{address:-1},{address:0.5},{start:65535,address:65535},{count:0},{count:126},{start:1},{fc:2},{fc:5},{fc:"4"},
    {unitId:0},{unitId:248},{unitId:1.01},{scale:0},{scale:Infinity},{scale:null},{expected:NaN},{expected:"230.5"},{tolerance:-1},{tolerance:null},
    {type:"toString"},{type:"float64"},{order:"AB"},{order:"ACBD"},{unit:""},{id:" "},{name:"\n"},{newField:0},{request:" "},{reply:null},{invalid:["FFF"]},{invalid:"FFFFFFFF"}])
    assert.throws(()=>inspect(patch));
  for (const s of [undefined,{},null,suite(),suite(sample,sample),suite(...Array(1001).fill(sample)),{...suite(sample),version:2}]) assert.throws(()=>run(s));
});
test("ambiguous or unreadable JSON never produces results",()=>{
  const json=JSON.stringify(suite(sample));
  assert.deepEqual(parse(json),suite(sample));
  for (const text of ["","null",json.slice(1),json.replace('"version"', '"version":1,"\\u0076ersion"'),
    json.replace('"fc"','"fc":5,"fc"'),json.replace("230.5","1e-999")," ".repeat(proof.limit+1)]) assert.throws(()=>parse(text));
});
test("every single-bit change to request or reply is rejected before decoding",()=>{
  for (const key of ["request","reply"]) {
    for (let i=0;i<bytes(sample[key]).length*8;i++) {
      const b=bytes(sample[key]);b[i>>3]^=1<<(i%8);
      const r=inspect({[key]:Buffer.from(b).toString("hex")});
      assert(!r.pass && !("value" in r));
      assert.match(r.errors.join(" "),/CRC/);
    }
  }
});
test("valid CRC cannot mask mismatches, malformed data or exceptions",()=>{
  for (const [patch,why] of [
    [{request:frame([2,4,0,0,0,2])},/Request unit/],
    [{request:frame([1,3,0,0,0,2])},/Request function/],
    [{request:frame([1,4,0,1,0,2])},/Start/],
    [{request:frame([1,4,0,0,0,1])},/Register count/],
    [{request:frame([1,4,0,0,2])},/Request length/],
    [{reply:frame([1,4,2,67,102,128,0])},/byte count/],
    [{reply:frame([2,4,4,67,102,128,0])},/Reply unit/],
    [{reply:frame([1,3,4,67,102,128,0])},/Reply function/],
    [{reply:frame([1,132,2])},/Exception code 0x02/],
    [{reply:frame([1,132,2,3])},/Exception length/],
    [{reply:frame([1,4,4,67,102,128])},/Reply length/],
    [{reply:frame([1,4,4,67,102,128,0,0])},/Reply length/],
    [{reply:"01 04 XX"},/whole hex/],[{reply:"0 10404436680006FDF"},/whole hex/],
    [{reply:frame([1,4,4,127,128,0,0])},/Non-finite/],
    [{reply:frame([1,4,4,127,192,0,0])},/Non-finite/],
    [{invalid:["43668000"]},/Reserved/],[{scale:1e308},/Non-finite/]
  ]) {
    const r=inspect(patch);
    assert(!r.pass && !("value" in r));
    assert.match(r.errors.join(" "),why);
  }
});
test("scale, tolerance and mixed batch",()=>{
  assert(inspect({expected:230,tolerance:0.5}).pass);
  assert(!inspect({expected:230,tolerance:0.4999}).pass);
  assert(inspect({scale:-2,expected:-461}).pass);
  assert(!inspect({scale:2}).pass);
  const r=run(suite(sample,{...sample,id:"alt",order:"CDAB"}));
  assert.equal(r.pass,false);assert.equal(r.passed,1);assert.equal(r.failed,1);
});
test("CLI exit codes and pack transport filtering",t=>{
  const dir=mkdtempSync(join(tmpdir(),"proof-"));
  t.after(()=>rmSync(dir,{recursive:true,force:true}));
  const file=join(dir,"case.json");
  function call(input,cmd="cli.mjs") {
    writeFileSync(file,JSON.stringify(input));
    return spawnSync(process.execPath,[cmd,file],{encoding:"utf8"});
  }
  assert.equal(call(suite(sample)).status,0);
  assert.equal(call(suite({...sample,expected:0})).status,1);
  assert.equal(call(suite()).status,2);
  const d={slug:"example",manufacturer:"Demo",model:"Sample",transport:"rtu",point:{...sample,value:230.5,raw:"43668000",invalid:["FFFFFFFF"]}};
  const out=call([d,{...d,transport:"tcp"},{...d,transport:"unspecified"},{...d,point:null}],"pack.mjs");
  assert.equal(out.status,0);
  assert.match(out.stderr,/2 skipped.*1 RTU/);
  assert.equal(run(parse(out.stdout)).passed,1);
  assert.deepEqual(parse(out.stdout).cases[0].invalid,["FFFFFFFF"]);
  for (const list of [[{...d,transport:"tcp"}],[{...d,point:{...d.point,invalid:["43668000"]}}],[{...d,point:{...d.point,value:123}}]]) {
    const bad=call(list,"pack.mjs");
    assert.equal(bad.status,2);assert.equal(bad.stdout,"");
  }
});
test("integer contract checks source tokens before IEEE rounding",()=>{
  const json=JSON.stringify(suite(sample));
  for (const token of ["65411.000000000001","1.00000000000000001","100000000000000001e-17","1e-9999"])
    assert.throws(()=>parse(json.replace('"start":0','"start":'+token)),/integer/);
  for (const token of ["4","4.00","0.4e1","400e-2"])
    assert.equal(parse(json.replace('"fc":4','"fc":'+token)).cases[0].fc,4);
});
