import test from "node:test";
import assert from "node:assert/strict";
import proof from "../docs/core.js";

const tcp = {
  id:"tcp",name:"Voltage",transport:"tcp",unitId:255,fc:4,start:10,count:3,address:11,
  type:"float32",order:"CDAB",scale:0.5,unit:"V",expected:115.25,tolerance:0,
  request:"12 34 00 00 00 06 FF 04 00 0A 00 03",
  reply:"12 34 00 00 00 09 FF 04 06 01 02 80 00 43 66"
};
const suite = (...cases)=>({version:1,name:"Offline",cases});
const inspect = patch=>proof.run(suite({...tcp,...patch})).results[0];

test("legacy RTU, explicit RTU and TCP coexist in a version 1 suite",()=>{
  const rtu = {...tcp,id:"legacy",unitId:1,start:0,address:0,count:2,order:"ABCD",
    request:"01 04 00 00 00 02 71 CB",reply:"01 04 04 43 66 80 00 6F DF"};
  delete rtu.transport;
  const input = suite(rtu,{...rtu,id:"rtu",transport:"rtu"},tcp);
  const report = proof.run(proof.parse(JSON.stringify(input)));
  assert.equal(report.engine,"Modbus Proof 1.2");
  assert.deepEqual(report.suite,input);
  assert.equal(report.passed,3);
  for (const r of report.results.slice(0,2)) assert(!("transactionId" in r));
  assert.deepEqual(report.results[2],{id:"tcp",pass:true,errors:[],transactionId:4660,
    wire:"80 00 43 66",canonical:"43 66 80 00",raw:230.5,value:115.25,delta:0});
});

test("transport and unit ranges are strict",()=>{
  for (const transport of ["TCP","",null,0,undefined,"udp"]) assert.throws(()=>inspect({transport}),/transport/);
  for (const unitId of [-1,256,1.5,"2"]) assert.throws(()=>inspect({unitId}),/unitId/);
  for (const unitId of [0,248,255]) assert.throws(()=>inspect({transport:"rtu",unitId}),/unitId/);
  for (const patch of [{count:126},{address:12},{fc:6},{invalid:["FFFF"]},{transactionId:4660}])
    assert.throws(()=>inspect(patch));
});

test("zero and maximum transaction IDs, unit zero and last register in a 125-register read",()=>{
  for (const id of ["0000","ffff"]) {
    const r = inspect({unitId:0,fc:3,start:65411,address:65535,count:125,type:"int16",order:"BA",expected:-1,
      request:id+"000000060003ff83007d",reply:id+"000000fd0003fa"+"00".repeat(248)+"feff"});
    assert(r.pass);
    assert.equal(r.transactionId,parseInt(id,16));
    assert.equal(r.wire,"FE FF");
  }
});

test("all bits in either MBAP header, request PDU, function and byte count are checked",()=>{
  for (const key of ["request","reply"]) {
    const original = Buffer.from(tcp[key].replaceAll(" ",""),"hex");
    for (let bit=0;bit<(key==="request"?12:9)*8;bit++) {
      const adu = Buffer.from(original);
      adu[bit>>3] ^= 1<<(bit%8);
      const r = inspect({[key]:adu.toString("hex")});
      assert(!r.pass && !("wire" in r),key+" bit "+bit);
      if (bit<16) {
        assert.match(r.errors.join(" "),/transaction ID/);
        assert(!("transactionId" in r));
      }
    }
  }
});

test("malformed ADUs and exceptions stop decoding even with matching lengths",()=>{
  for (const [patch,why] of [
    [{reply:"12 34 00 00 00 03 FF 84 02"},/Exception code 0x02/],
    [{reply:"12 34 00 00 00 04 FF 84 02 03"},/Exception length/],
    [{reply:"12 34 00 00 00 03 FF 83 02"},/Reply function/],
    [{reply:tcp.reply.slice(0,-3).replace("09","08")},/Reply length/],
    [{reply:tcp.reply.replace("09","0B")+" 01 02"},/Reply length/],
    [{request:tcp.request.replace("06","08")+" 00 00"},/Request length/],
    [{reply:tcp.reply+" 00 00"},/MBAP length/],
    [{request:tcp.request+tcp.request},/MBAP length/],
    [{reply:"00".repeat(261)},/whole hex/],
    [{request:"12 34 00 00 00 02 FF 04"},/whole hex/],
    [{reply:tcp.reply+"g"},/whole hex/],
    [{reply:tcp.reply.slice(1)},/whole hex/]
  ]) {
    const r = inspect(patch);
    assert(!r.pass && !("wire" in r));
    assert.match(r.errors.join(" "),why);
  }
});

test("TCP uses wire-order reserved patterns, finite readings and scaled tolerance",()=>{
  const reserved = inspect({invalid:["80004366"]});
  assert.match(reserved.errors.join(" "),/Reserved/);
  assert(!("value" in reserved));
  assert.equal(reserved.transactionId,4660);
  assert.match(inspect({reply:tcp.reply.replace("80 00 43 66","00 00 7F 80")}).errors.join(" "),/Non-finite/);
  assert(inspect({expected:115,tolerance:0.25}).pass);
  assert(!inspect({expected:115,tolerance:0.249}).pass);
});
