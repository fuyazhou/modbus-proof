"use strict";
const $ = id=>document.getElementById(id);
const el = (tag,text)=> {
  const node=document.createElement(tag);
  node.textContent=text;
  return node;
};
const demo = {
  version:1,name:"Synthetic meter checks",
  cases:[
    {id:"HZ",name:"Line frequency",unitId:4,fc:4,start:10,count:2,address:10,type:"float32",order:"ABCD",scale:1,unit:"Hz",expected:50,tolerance:0.01,request:"04 04 00 0A 00 02 51 9C",reply:"04 04 04 00 00 42 48 9E 12"},
    {id:"V1",name:"Phase voltage",unitId:1,fc:4,start:0,count:2,address:0,type:"float32",order:"ABCD",scale:1,unit:"V",expected:230.5,tolerance:0.1,request:"01 04 00 00 00 02 71 CB",reply:"01 04 04 43 66 80 00 6F DF"},
    {id:"TEMP",name:"Panel temperature",unitId:7,fc:3,start:20,count:1,address:20,type:"int16",order:"AB",scale:0.1,unit:"°C",expected:-11.8,tolerance:0.05,request:"07 03 00 14 00 01 C4 68",reply:"07 03 02 FF 8A F0 13"}
  ]
};
const tcpDemo = {
  version:1,name:"Synthetic TCP meter",
  cases:[
    {id:"TCP-V",name:"Phase voltage",transport:"tcp",unitId:1,fc:4,start:0,count:3,address:0,type:"float32",order:"ABCD",scale:1,unit:"V",expected:230.5,tolerance:0.1,
      request:"00 2A 00 00 00 06 01 04 00 00 00 03",reply:"00 29 00 00 00 09 01 04 06 43 66 80 00 89 13"},
    {id:"TCP-HZ",name:"Line frequency",transport:"tcp",unitId:1,fc:4,start:0,count:3,address:2,type:"uint16",order:"BA",scale:0.01,unit:"Hz",expected:50.01,tolerance:0.005,
      request:"00 2A 00 00 00 06 01 04 00 00 00 03",reply:"00 2A 00 00 00 09 01 04 06 43 66 80 00 89 13"}
  ]
};
const numberKeys = "unitId fc start count address scale expected tolerance".split(" ");
const controls = [
  ["id","Case ID",1],["name","Point name",2],["transport","Transport",1,["rtu","tcp"]],
  ["unitId","Unit ID"],["fc","Function",1,[3,4]],["start","Block start"],["count","Registers"],
  ["address","Point address"],["type","Data type",1,["float32","uint32","int32","uint16","int16"]],["order","Byte order",1,["ABCD","CDAB","BADC","DCBA","AB","BA"]],["scale","Scale"],
  ["unit","Unit"],["expected","Expected"],["tolerance","± Tolerance"],["invalid","Reserved hex"],
  ["request","Request · hex",4],["reply","Reply · hex",4]
];
let suite,index,report,challenge,manualExamples;
function message(node,text="") {
  node.hidden=!text;
  node.textContent=text;
}
function route() {
  if (!$("reviewOptions")) return;
  const individual=manualExamples || suite.cases.some(c=>c.transport==="tcp");
  $("scope").hidden=!individual;
  $("reviewOptions").hidden=individual;
  $("reviewOptions").open=false;
}
function noteForTeam() {
  // Never interpolate frame contents, IDs, labels, error strings or other input text.
  const n=report.suite.cases.filter(c=>c.transport==="tcp").length;
  const beforeValue=report.results.filter(r=>!r.pass && r.value===undefined).length;
  return [
    "Modbus Proof | Offline read checks",
    "RTU cases: "+(report.results.length-n),
    "TCP cases: "+n,
    "Passed: "+report.passed,
    "Review warnings: "+report.results.filter(r=>r.warning).length,
    "Failed before a usable value: "+beforeValue,
    "Outside tolerance: "+(report.failed-beforeValue),
    "",
    "Stored exchanges only. No hardware verification.",
    "Confirm capture pairing, device revision and expected values before sign-off."
  ].join("\n");
}
function markEdited() {
  if (suite.name===PzemBlock.example().name || suite.name==="PZEM AC · Supplied references") {
    suite.name="Edited PZEM AC · Verify inputs";
    $("title").textContent=$("suiteName").value=suite.name;
  }
  if (suite.name===manualSuite.name) {
    suite.name="Edited manual examples · Verify against source";
    $("title").textContent=$("suiteName").value=suite.name;
  }
}
function invalidate() {
  route();
  $("note").disabled=true;
  $("preview").textContent="Run the suite to refresh the note.";
  report=null;
  $("next").hidden=true;
  message($("error"));
  $("paper").textContent="Run the suite before printing.";
  $("score").textContent="Pending · Run suite to refresh";
  $("finding").textContent="Edited · Run the suite to check your changes.";
  $("finding").className="";
  $("hint").hidden=true;
  for (const id of ["save","report","print"]) $(id).disabled=true;
  for (const badge of document.querySelectorAll("#cases small")) {
    badge.className="";
    badge.textContent="PENDING";
  }
}
function readNumber(key,s) {
  if (!DecimalProof.representable(s) || !Proof.integerToken(key,s)) return null;
  return /^-?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/i.test(s) && !(Number(s)===0 && /[1-9]/.test(s.split(/e/i)[0])) ? Number(s) : null;
}
for (const [key,name,span=1,options] of controls) {
  const label=el("label",name);
  const control=document.createElement(options?"select":["request","reply"].includes(key)?"textarea":"input");
  if (options) for (const value of options) control.add(new Option(key==="fc"?"FC0"+value:key==="transport"?value.toUpperCase():value,value));
  control.id=key;
  if (key==="request") control.rows=1;
  control.spellcheck=false;
  control.autocomplete="off";
  label.className="span"+span;
  label.append(control);
  $("inputs").append(label);
  control.oninput=()=>{
    const c=suite.cases[index];
    markEdited();
    c[key]=numberKeys.includes(key)?readNumber(key,control.value):control.value;
    if (key==="transport") {
      if (control.value==="rtu") delete c.transport;
      describeFrame(c);
    }
    if (key==="invalid") {
      if (control.value.trim()) c.invalid=control.value.trim().split(/[ ,]+/);
      else delete c.invalid;
    }
    if (key==="type" && control.value.endsWith("16")!==($("order").value.length===2))
      c.order=$("order").value=control.value.endsWith("16")?"AB":"ABCD";
    invalidate();
    $("cases").children[index].firstChild.textContent=c.name||"Unnamed";
  };
}
$("suiteName").oninput=()=>{
  suite.name=$("title").textContent=$("suiteName").value;
  invalidate();
};
function describeFrame(c) {
  $("frameHelp").textContent=c.transport==="tcp"
    ?"TCP requires a complete MBAP header and PDU, without CRC."
    :"RTU requires the complete frame including both CRC bytes.";
}
function select(i) {
  index=i;
  const c=suite.cases[i],r=report?.results[i];
  for (const [key] of controls) $(key).value=c[key]??(key==="transport"?"rtu":"");
  describeFrame(c);
  $("position").textContent="CASE "+(i+1)+" / "+suite.cases.length;
  Array.from($("cases").children).forEach((b,j)=>b.setAttribute("aria-pressed",i===j));
  $("remove").disabled=suite.cases.length===1;
  $("copy").disabled=suite.cases.length===1000;
  const box=$("finding");
  const pristine = original => challenge && r && !r.pass && JSON.stringify(c)===JSON.stringify(original);
  const wordFault=pristine(demo.cases[0]), tcpFault=pristine(tcpDemo.cases[0]);
  const hint=$("hint");
  hint.hidden=!(wordFault || tcpFault);
  hint.replaceChildren();
  if (wordFault || tcpFault) {
    const action=el("button",tcpFault?"Use reply 42 and rerun":"Try CDAB and rerun");
    action.onclick=()=>{
      if (tcpFault) c.reply=tcpDemo.cases[1].reply;
      else c.order="CDAB";
      run();
      $("finding").focus();
    };
    hint.append(el("span",tcpFault
      ?"Reply 41 belongs to another transaction. Use the saved response for request 42 from the synthetic example. Preserve original bytes in real investigations."
      :"The synthetic meter sends the low word first. Try CDAB to read the frequency."),action);
  }
  if (!r) return;
  box.className=r.pass?"pass":"fail";
  box.replaceChildren(el("b",r.pass?"Pass":"Fail"),el("span","Expected "+c.expected+" ± "+c.tolerance+" "+c.unit));
  if (c.transport==="tcp" && r.transactionId!==undefined) box.append(el("code","TCP · Transaction "+r.transactionId));
  if (r.value!==undefined) {
    // Keep failed and zero-tolerance readings exact. Rounding is display-only.
    const compact=Number(r.value.toPrecision(12));
    const shortened=!r.exactValue && r.pass && compact!==r.value && Math.abs(r.value-compact)<c.tolerance/10;
    const reading=el("strong",(shortened?"≈ "+compact:r.exactValue??r.value)+" "+c.unit);
    if (shortened) reading.title="Unrounded result: "+r.value+" "+c.unit;
    box.append(reading,el("code",r.wire+" → "+r.canonical+" · Raw "+r.raw+" × "+c.scale));
  }
  if (r.warning) {
    const note=el("p","Review · "+r.warning);
    note.className="review";
    box.append(note);
  }
  if (r.exactDelta) box.append(el("code","Absolute error "+r.exactDelta));
  for (const msg of r.errors) box.append(el("p",msg));
}
function draw() {
  $("title").textContent=$("suiteName").value=suite.name;
  $("cases").replaceChildren();
  suite.cases.forEach((c,i)=>{
    const btn=el("button",""),r=report?.results[i];
    const badge=el("small",r?r.pass?"PASS":"FAIL":"PENDING");
    badge.className=r?r.pass?"pass":"fail":"";
    if (r?.warning && r.pass) { badge.textContent="REVIEW"; badge.className="review"; }
    btn.append(el("b",c.name||"Unnamed"),badge);
    btn.onclick=()=>select(i);
    $("cases").append(btn);
  });
  select(index);
  const list=$("cases"), active=list.children[index];
  const dy=active.getBoundingClientRect().top-list.getBoundingClientRect().top;
  if (dy<0 || dy+active.offsetHeight>list.clientHeight) list.scrollTop+=dy;
}
function run() {
  invalidate();
  try {
    const json=JSON.stringify(suite);
    report=Proof.run(Proof.parse(json));
    $("next").hidden=!report.failed;
    const warnings=report.results.filter(r=>r.warning).length;
    $("score").textContent=report.passed+" passed   /   "+report.failed+" failed"+(warnings?" · "+warnings+" to review":"");
    for (const id of ["save","report","print"]) $(id).disabled=false;
    buildPaper();
    $("preview").textContent=noteForTeam();
    $("note").disabled=false;
  } catch(e) { message($("error"),e.message); }
  draw();
}
function openSuite(data,isDemo=false) {
  // Keep the four-model example on individual review through edits and reimports.
  manualExamples=data===manualSuite || manualSuite.cases.every(example=>
    data.cases.some(c=>c.id===example.id && c.request===example.request));
  suite=structuredClone(data);
  challenge=isDemo;
  index=0;
  run();
}
$("run").onclick=run;
$("again").onclick=()=>{
  run();
  (report?$("score"):$("error")).scrollIntoView({block:"center"});
};
$("next").onclick=()=>{
  for (let step=1;step<=suite.cases.length;step++) {
    const i=(index+step)%suite.cases.length;
    if (!report.results[i].pass) {
      select(i);
      $("cases").children[i].focus();
      return;
    }
  }
};
$("manuals").onclick=()=>{
  if (confirm("Replace this suite with 10 readings from published examples? Save your work first.")) openSuite(manualSuite);
};
$("sample").onclick=()=>{if(confirm("Replace the current suite with the synthetic demo?")) openSuite(demo,true);};
$("tcpSample").onclick=()=>{if(confirm("Replace the current suite with the synthetic TCP example?")) openSuite(tcpDemo,true);};
$("copy").onclick=()=>{
  const copy={...suite.cases[index]};
  let i=suite.cases.length+1;
  do { copy.id="case-"+i++; } while(suite.cases.some(c=>c.id===copy.id));
  markEdited();
  suite.cases.splice(++index,0,copy);
  invalidate(); draw(); $("name").focus();
};
$("remove").onclick=()=>{
  if (!confirm("Remove this case from the suite?")) return;
  markEdited();
  suite.cases.splice(index,1);
  index=Math.min(index,suite.cases.length-1);
  invalidate(); draw();
};
function save(data,name) {
  let blob=new Blob([JSON.stringify(data,null,2)],{type:"application/json"});
  if (name==="suite" && blob.size>Proof.limit) blob=new Blob([JSON.stringify(data)],{type:"application/json"});
  download(blob,name+".json");
}
function download(blob,name) {
  const link=document.createElement("a");
  link.href=URL.createObjectURL(blob);
  link.download=name;
  link.click();
  setTimeout(()=>URL.revokeObjectURL(link.href),1000);
}
$("note").onclick=()=>{
  if (report) download(new Blob([noteForTeam()+"\n"],{type:"text/plain;charset=utf-8"}),"read-checks.txt");
};
$("save").onclick=()=>save(report.suite,"suite");
$("report").onclick=()=>save(report,"report");
function buildPaper() {
  const paper=$("paper");
  paper.replaceChildren(el("h1","Register Bench · "+report.engine),el("h2",suite.name+" · "+$("score").textContent),
    el("p",new Date().toISOString()+" · Stored reads only. No hardware verification. Point addresses are zero-based."));
  suite.cases.forEach((c,i)=>{
    const r=report.results[i],block=el("section","");
    block.append(el("h3",(r.pass?"PASS":"FAIL")+" · "+c.id+" · "+c.name),
      el("p",(c.transport==="tcp"?"TCP · Transaction "+(r.transactionId??"unavailable"):"RTU")+" · Unit "+c.unitId+" · FC0"+c.fc+" · Block "+c.start+" + "+c.count+" registers · Point "+c.address+" · "+c.type+" / "+c.order+" × "+c.scale),
      el("p","Reserved wire hex "+(c.invalid?.join(", ")||"—")),
      el("p","Expected "+c.expected+" ± "+c.tolerance+" "+c.unit+" · Observed "+(r.exactValue??r.value??"unavailable")+" · Absolute error "+(r.exactDelta??r.delta??"—")),
      el("pre","TX "+c.request+"\nRX "+c.reply+(r.wire?"\nWire "+r.wire+" → "+r.canonical+" · Raw "+(r.raw??"—"):"")),
      el("b",r.errors.join(" ")));
    if (r.warning) block.append(el("p","Review · "+r.warning));
    paper.append(block);
  });
}
$("print").onclick=()=>window.print();
let fileRevision=0;
$("import").onclick=()=>{
  ++fileRevision;
  $("load").disabled=false;
  $("file").value=$("json").value="";
  message($("bad"));
  $("dialog").showModal();
};
$("cancel").onclick=()=>$("dialog").close();
$("file").onchange=async()=>{
  const revision=++fileRevision;
  const file=$("file").files[0];
  $("load").disabled=Boolean(file);
  if (!file) return;
  $("json").value="";
  message($("bad"));
  try {
    if (file.size>Proof.limit) throw Error("Suite exceeds 4 MiB.");
    const content=new TextDecoder("utf-8",{fatal:true}).decode(await file.arrayBuffer());
    if (revision===fileRevision) $("json").value=content;
  } catch(e) { if (revision===fileRevision) message($("bad"),e.message); }
  finally { if (revision===fileRevision) $("load").disabled=false; }
};
$("json").oninput=()=>{
  ++fileRevision;
  $("file").value="";
  $("load").disabled=false;
  message($("bad"));
};
$("load").onclick=()=>{
  try {
    const data=Proof.parse($("json").value);
    openSuite(data);
    $("dialog").close();
  } catch(e) { message($("bad"),e.message); }
};
for(const [id,name,,unit] of PzemBlock.points) {
  const label=el("label",name+(unit==="1"?"":" · "+unit));
  const input=document.createElement("input");
  input.id="pz"+id;
  input.inputMode="decimal";
  input.autocomplete="off";
  label.append(input);
  $("pzFields").append(label);
}
$("pzFields").oninput=()=>{
  message($("pzError"));
  message($("pzDraft"),"Draft changed. Check six readings to replace the previous suite below.");
};
function loadBlock(data,example=false) {
  if (!confirm("Replace the suite below with six checks? Save your current suite first.")) return;
  message($("pzError"));
  openSuite(data);
  message($("pzDraft"),example?"Showing a synthetic example. Your draft has not been checked.":"The last check created a separate suite below.");
  const failed=report?.results.findIndex(r=>!r.pass);
  if (failed>=0) select(failed);
  $("score").focus();
  $("score").scrollIntoView({block:"center"});
}
$("pzCheck").onclick=()=>{
  try {
    const id=$("pzUnit").value.trim();
    const unit=/^\d{1,3}$/.test(id)?Number(id):NaN;
    if (!Number.isInteger(unit)||unit<1||unit>247) throw Error("Enter a unit ID from 1 to 247.");
    const pair=["Request","Reply"].map(field=>{
      const hex=$("pz"+field).value.trim();
      if (!Proof.frameBytes(hex).length) throw Error(field+" must contain just the hex bytes of one frame.");
      return hex;
    });
    const values=PzemBlock.points.map(([id,name])=>{
      const n=readNumber("expected",$("pz"+id).value.trim());
      if (!Number.isFinite(n)||n<0) throw Error("Check the reference for "+name+". Enter a nonnegative decimal.");
      if (id==="PF" && n>1) throw Error("Power factor must be a ratio from 0 to 1. Enter 0.9 for 90%.");
      return n;
    });
    loadBlock(PzemBlock.build(unit,...pair,values));
  } catch(e) { message($("pzError"),e.message+" The suite below is unchanged."); }
};
$("pzClear").onclick=()=>{
  for(const input of $("pzFields").querySelectorAll("input")) input.value="";
  message($("pzError"));
  message($("pzDraft"),"Draft cleared. The suite below is unchanged and may still include your frames.");
  $("pzUnit").focus();
};
$("pzExample").onclick=()=>loadBlock(PzemBlock.example(),true);
const initial=new URLSearchParams(location.search).get("demo");
if (initial==="pzem") { $("pzem").open=true; openSuite(PzemBlock.example()); }
else if (initial==="manuals") openSuite(manualSuite);
else openSuite(initial==="tcp"?tcpDemo:demo,true);
