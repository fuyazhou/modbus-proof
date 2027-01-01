import test from "node:test";
import assert from "node:assert/strict";
import proof from "../docs/core.js";

const rtu = {
  id:"sample",name:"Counter",unitId:7,fc:3,start:5,count:1,address:5,
  type:"uint16",order:"AB",scale:1,unit:"ticks",expected:0xABCD,tolerance:0,
  request:"07:03:00:05:00:01:94:6D",reply:"07:03:02:ab:Cd:8e:E1"
};
const tcp = {...rtu,transport:"tcp",
  request:"12:34:00:00:00:06:07:03:00:05:00:01",reply:"12:34:00:00:00:05:07:03:02:AB:CD"};
const inspect = c=>proof.run({version:1,name:"Synthetic",cases:[c]}).results[0];

test("colon-delimited RTU and TCP frames decode like the other hex formats",()=>{
  for (const c of [rtu,tcp]) {
    const result=inspect({...c,request:" \t"+c.request,reply:c.reply+"\r\n"});
    assert(result.pass);
    assert.equal(result.wire,"AB CD");
    for (const separator of [""," "," 0x"]) {
      const format = s=>(separator===" 0x"?"0x":"")+s.replaceAll(":",separator);
      assert.deepEqual(inspect({...c,request:format(c.request),reply:format(c.reply)}),result);
    }
  }
});

test("reject malformed colon delimiters, prefixes, log text and timestamps",()=>{
  assert.deepEqual(proof.bytes("00:01"),[]); // Raw register data keeps its existing grammar.
  for (const bad of [":07","07:","07::03","7:03","07:003","07:XX","07: 03","07 :03",
    "07:03\n00","07:03 00","07:0300","0x07:0x03","07:0x03","07:03,00",
    "TX: "+rtu.request,"12:34:56 "+rtu.request,rtu.reply+" [OK]"," ".repeat(2044)+"07:03"]) {
    assert.deepEqual(proof.frameBytes(bad),[],bad);
  }
  for (const key of ["request","reply"]) {
    const result=inspect({...rtu,[key]:rtu[key].replace(":","::")});
    assert(!result.pass);
    assert.match(result.errors[0],new RegExp("^"+key+".*AA:BB:CC","i"));
  }
  assert(!inspect({...rtu,request:"12:34:56"}).pass);
});

test("colon input still checks both CRCs, MBAP length and transaction ID",()=>{
  for (const [c,error] of [
    [{...rtu,request:rtu.request.slice(0,-2)+"00"},/Request CRC/],
    [{...rtu,reply:rtu.reply.slice(0,-2)+"00"},/Reply CRC/],
    [{...tcp,request:tcp.request.replace(":06:",":05:")},/Request MBAP length/],
    [{...tcp,reply:tcp.reply.replace("12:34","12:35")},/Reply transaction ID/]
  ]) {
    const result=inspect(c);
    assert(!result.pass);
    assert.match(result.errors[0],error);
    assert(!("raw" in result));
  }
});
