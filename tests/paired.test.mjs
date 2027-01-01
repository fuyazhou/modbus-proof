import test from "node:test";
import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import PairedCSV from "../docs/paired.js";
import RevisionGate from "../docs/revisions.js";

const header = "id,name,transport,unitId,fc,start,count,address,type,order,scale,unit,expected,tolerance,request,reply,beforeRun,beforeValue,beforeUnit,afterRun,afterValue,afterUnit";
const defaults = {
  id:"p1", name:"Voltage", transport:"tcp", unitId:1, fc:4, start:0, count:3, address:0,
  type:"float32", order:"ABCD", scale:1, unit:"V", expected:230.5, tolerance:0.1,
  request:"000200000006010400000003", reply:"000200000009010406436680008913",
  beforeRun:"old", beforeValue:230.7, beforeUnit:"V", afterRun:"new", afterValue:230.6, afterUnit:"V"
};
function row(changes = {}) {
  const fields = {...defaults, ...changes};
  return header.split(",").map(key => {
    const text = String(fields[key]);
    return /[",\r\n]/.test(text) ? '"' + text.replaceAll('"','""') + '"' : text;
  }).join(",");
}
const csv = (...rows) => Buffer.from([header,...rows.map(row)].join("\n"));
const compare = async bytes => RevisionGate.compareRuns(...await PairedCSV.parse(bytes));
const decode = bytes => JSON.parse(new TextDecoder().decode(bytes));

test("UTF-8 BOM, quoted data and CRLF preserve literal text and bind both runs to the generated suite", async () => {
  const name = '=HYPERLINK("a,b") <img onerror=alert(1)> 電壓';
  const source = Buffer.from(["\uFEFF"+header,row({id:"__proto__",name,beforeRun:'A,"1"',afterValue:"2.306e2"}),""].join("\r\n"));
  const pending = PairedCSV.parse(source);
  source.fill(0);
  const files = await pending;
  assert.equal(files.length,3);
  assert.ok(files.every(file => file instanceof Uint8Array));
  const [suite, before, after] = files.map(decode);
  assert.equal(suite.name,"Paired CSV reference");
  assert.equal(suite.cases[0].name,name);
  assert.equal(before.run,'A,"1"');
  assert.equal(after.run,"new");
  assert.deepEqual(after.readings,[{id:"__proto__",unit:"V",value:230.6}]);
  const hash = createHash("sha256").update(files[0]).digest("hex");
  assert.equal(before.suiteSha256,hash);
  assert.equal(after.suiteSha256,hash);
  const result = await RevisionGate.compareRuns(...files);
  assert.equal(result.status,"PASS");
  assert.equal(result.counts.RECOVERED,1);
});

test("blank values, explicit units, zero and reference warnings retain gate semantics", async () => {
  const files = await PairedCSV.parse(csv(
    {beforeValue:"",afterValue:0}, {id:"b",beforeValue:230.5,afterUnit:"mV"},
    {id:"c",expected:0,reply:"000200000009010406000000008913",beforeValue:0,afterValue:0}
  ));
  assert.equal(decode(files[1]).readings[0].value,null);
  assert.equal(decode(files[2]).readings[0].value,0);
  const result = await RevisionGate.compareRuns(...files);
  assert.equal(result.status,"HOLD");
  assert.equal(result.counts.REGRESSED,1);
  assert.equal(result.counts.UNRESOLVED,2);
  assert.match(result.after.rows[2].warning,/zero/i);
});

test("reject malformed CSV, extra fields, alternate headers and invalid encoding", async () => {
  for (const source of [
    header, header+"\n", header.replace("name","id")+"\n"+row(),
    header+",invalid\n"+row()+",FFFF", header+"\n"+row()+",",
    header+"\n"+row().slice(0,-2), header+"\n"+row()+"\n\n",
    ...['"open','a"b','"quoted"x','"quoted" '].map(name => header+"\n"+row().replace("Voltage",name))
  ]) await assert.rejects(PairedCSV.parse(Buffer.from(source)),/CSV/i);
  await assert.rejects(PairedCSV.parse(Buffer.from([255])),/UTF-8/);
  for (const source of [null,header,Buffer.alloc(0),Buffer.alloc(4194305)])
    await assert.rejects(PairedCSV.parse(source),/4 MiB/);
});

test("reject ambiguous numeric tokens without echoing untrusted data", async () => {
  for (const token of [" ","1 ", " 1", "1\n","01","+1",".1","1.","1e","null","false","NaN","Infinity",
    "1e999","1e-999","9007199254740993",'1,"x":0','=SUM(1,2)','"3"']) {
    await assert.rejects(PairedCSV.parse(csv({afterValue:token})),/CSV row 2 · afterValue/);
  }
  await assert.rejects(PairedCSV.parse(csv({unitId:"1.00000000000000000001"})),/unitId must be an integer/);
  await assert.rejects(PairedCSV.parse(csv({expected:""})),/expected/);
});

test("require consistent run labels, units, valid references and distinct runs at comparison", async () => {
  for (const key of ["beforeRun","afterRun","beforeUnit","afterUnit"])
    await assert.rejects(PairedCSV.parse(csv({[key]:" ",beforeValue:"",afterValue:""})),/row 2/);
  for (const key of ["beforeRun","afterRun"])
    await assert.rejects(PairedCSV.parse(csv({}, {id:"b",[key]:"different"})),/row 3/);
  await assert.rejects(PairedCSV.parse(csv({afterUnit:"V\u202e"})),/engineering unit/);
  await assert.rejects(PairedCSV.parse(csv({},{})),/duplicate id/i);
  await assert.rejects(PairedCSV.parse(csv({transport:""})),/transport/);
  await assert.rejects(compare(csv({afterRun:" old "})),/different run labels/);
});

test("accept exactly 1000 cases and reject another record", async () => {
  const rows = Array.from({length:1000}, (_,i) => ({id:String(i)}));
  assert.equal(decode((await PairedCSV.parse(csv(...rows)))[0]).cases.length,1000);
  await assert.rejects(PairedCSV.parse(csv(...rows,{})),/1,000/);
});
