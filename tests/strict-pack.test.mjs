import test from "node:test";
import assert from "node:assert/strict";
import {spawnSync} from "node:child_process";
import {mkdtempSync,rmSync,writeFileSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {fileURLToPath} from "node:url";

const point={name:"Current",unit:"A",fc:3,address:1,type:"uint16",order:"AB",scale:1,raw:"00 01",value:1};
const profile={slug:"meter",manufacturer:"Demo",model:"Sample",transport:"rtu",point};
const source=JSON.stringify([profile]);
function reject(t,input) {
  const dir=mkdtempSync(join(tmpdir(),"strict-pack-"));
  t.after(()=>rmSync(dir,{recursive:true,force:true}));
  const file=join(dir,"devices.json");
  writeFileSync(file,input);
  const result=spawnSync(process.execPath,[fileURLToPath(new URL("../pack.mjs",import.meta.url)),file],{encoding:"utf8"});
  assert.equal(result.status,2,result.stdout.slice(0,300));
  assert.equal(result.stdout,"");
  assert.ok(result.stderr.trim());
  return result.stderr;
}

test("pack rejects duplicate fields before an earlier value can be overwritten",t=>{
  reject(t,source.replace('"transport":','"transport":"tcp","transport":'));
  reject(t,source.replace('"raw":','"r\\u0061w":"FFFF","raw":'));
});
test("pack rejects lossy numeric tokens before building frames",t=>{
  for (const [field,token] of [["address","1.00000000000000001"],["fc","2.99999999999999999"],["value","1.00000000000000001"],["scale","1e9999"]])
    reject(t,source.replace(new RegExp('"'+field+'":\\d+'),'"'+field+'":'+token));
  reject(t,source.replace('"raw":','"reference":1e9999,"raw":'));
});
test("pack rejects malformed bytes, missing labels and coercible label values",t=>{
  for (const raw of ["0 001","00:01","00 01x","0001\u0000",["0001"]])
    reject(t,JSON.stringify([{...profile,point:{...point,raw}}]));
  for (const model of ["   ",true,["Sample"]]) reject(t,JSON.stringify([{...profile,model}]));
  reject(t,JSON.stringify([{...profile,point:{...point,name:42}}]));
});
test("pack rejects malformed UTF-8 and inputs over 16 MiB",t=>{
  const bytes=Buffer.from(source);
  bytes[bytes.indexOf("Demo")]=0xff;
  assert.match(reject(t,bytes),/utf-?8/i);
  const large=Buffer.alloc(16*1024*1024+1,32);
  large.write(source);
  assert.match(reject(t,large),/16 MiB/);
});
