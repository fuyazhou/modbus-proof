"use strict";
(() => {
  const el=id=>document.getElementById(id);
  const encode=obj=>new TextEncoder().encode(JSON.stringify(obj,null,2)+"\n");
  let generation=0,base=null,result=null,sample=null;
  const labels=Array.from(document.querySelectorAll("th"),cell=>cell.textContent);
  function status(head,detail="") {
    el("status").textContent=head;
    el("counts").textContent=detail;
    el("status").closest(".score").dataset.verdict=head.split(" ")[0];
  }
  function scope(suite) {
    // Offline kits may omit the external review links.
    const options=el("scopeOptions");
    if(!options)return;
    options.hidden=!suite;
    el("rtuOption").hidden=!suite||Proof.needsCustomReview(suite)||
      manualSuite.cases.every(example=>suite.cases.some(c=>c.id===example.id && c.request===example.request));
  }
  function clearResult() {
    generation++;
    scope(null);
    result=sample=null;
    el("error").hidden=el("results").hidden=true;
    el("saveActual").disabled=el("saveResults").disabled=true;
    el("issuesOnly").checked=false;
    el("runLabel").textContent="Supply one scaled value and unit per case.";
    for (const id of ["error","summary","rows"]) el(id).replaceChildren();
    status("Waiting for readings");
  }
  function clear() {
    clearResult();
    base=null;
    el("actualFile").value=el("baselineFile").value="";
    el("baseLabel").textContent="Choose a passing Proof v1 suite.";
    el("saveTemplate").disabled=el("actualFile").disabled=true;
    el("fingerprint").hidden=true;
    el("sha").textContent="";
    status("Waiting for a suite");
  }
  function error(err) {
    clearResult();
    el("error").textContent=err.message||"Unable to read this file.";
    el("error").hidden=false;
    status("HOLD · No comparison");
  }
  async function read(file) {
    if(!file||file.size>Proof.limit)throw Error("Choose a file up to 4 MiB.");
    return new Uint8Array(await file.arrayBuffer());
  }
  function cell(tr,index,value,detail="",bold=false) {
    const td=tr.insertCell();
    td.dataset.label=labels[index];
    const text=document.createElement(bold?"strong":"span");
    text.textContent=value;
    td.append(text);
    if(detail){
      const note=document.createElement("small");
      note.textContent=detail;
      td.append(note);
    }
  }
  function render() {
    const body=el("rows");
    body.replaceChildren();
    if(!result)return;
    for(const r of result.rows){
      const issue=r.status!=="PASS"||r.warning;
      if(el("issuesOnly").checked&&!issue)continue;
      const tr=body.insertRow();
      if(issue)tr.dataset.issue="true";
      cell(tr,0,r.name??"Unknown case",r.id);
      const rounded=r.tolerance!==null && String(r.tolerance).length>12;
      cell(tr,1,r.expected===null?"—":r.expected+" "+r.unit,
        r.tolerance===null?"":rounded?"± ≈"+r.tolerance.toExponential(6):"± "+r.tolerance);
      if(rounded)tr.cells[1].title="Exact tolerance ± "+r.tolerance;
      cell(tr,2,r.actual===null?"—":r.actual+" "+r.actualUnit);
      cell(tr,3,r.delta??"—");
      cell(tr,4,r.status,[r.status==="PASS"?"":r.reason,r.warning].filter(Boolean).join(" "),true);
    }
    el("empty").hidden=body.rows.length>0;
  }
  async function compare(bytes) {
    const current=generation;
    const comparison=await DecoderGate.report(base,bytes);
    if (current!==generation)return;
    result=comparison;
    scope(base.suite);
    const s=result.summary;
    el("runLabel").textContent=result.run;
    el("saveResults").disabled=false;
    el("results").hidden=false;
    status(result.status+" · "+s.passed+" of "+s.total+" matched",
      s.failed+" failed · "+s.missing+" missing · "+s.extra+" extra · "+s.blocked+" blocked · "+s.warnings+" warnings");
    el("summary").textContent=sample?
      (result.status==="FAIL"?"Injected example · Power is 10× too large. Check the scale.":"Software loopback · Five recorded readings with units from the point map."):
      "Supplied readings only. The report contains point names and values.";
    render();
  }
  async function load(file,example=false,inject=false) {
    clear();
    const current=generation;
    status("Checking the baseline…");
    try {
      const b=await DecoderGate.baseline(example?new TextEncoder().encode(loopbackSuite):await read(file));
      if (current!==generation)return;
      el("baseLabel").textContent=b.suite.name+" · "+b.suite.cases.length+" cases";
      el("sha").textContent=b.sha256;
      el("fingerprint").hidden=false;
      if(!b.reference.pass){
        const i=b.reference.results.findIndex(r=>!r.pass);
        throw Error("Baseline failed at "+b.suite.cases[i].id+". "+b.reference.results[i].errors.join(" ")+" Review it in Modbus Proof.");
      }
      base=b;
      scope(base.suite);
      el("saveTemplate").disabled=el("actualFile").disabled=false;
      status("Ready for readings","Baseline passed · "+b.reference.passed+" cases");
      if(example){
        sample=structuredClone(loopbackOutput);
        if(inject){
          sample.run="Injected fault · Power scale ×10";
          sample.readings.find(r=>r.id==="p005").value=-12345.6;
        }
        await compare(encode(sample));
        if(current===generation)el("saveActual").disabled=false;
      }
    } catch(e) { if (current===generation)error(e); }
  }
  function download(name,data) {
    if(!data)return;
    const url=URL.createObjectURL(new Blob([encode(data)],{type:"application/json"}));
    const a=document.createElement("a");
    a.href=url;a.download=name;a.click();
    setTimeout(()=>URL.revokeObjectURL(url),30000);
  }
  el("baselineFile").onchange=e=>{
    const file=e.target.files[0];
    if(file)load(file);
  };
  el("actualFile").onchange=async e=>{
    const file=e.target.files[0];e.target.value="";
    if(!file||!base)return;
    clearResult();
    const current=generation;
    try{
      const data=await read(file);
      if(current===generation)await compare(data);
    }catch(err){if(current===generation)error(err);}
  };
  el("loadExample").onclick=()=>load(null,true,true);
  el("loadRecorded").onclick=()=>load(null,true);
  el("issuesOnly").onchange=render;
  el("clear").onclick=clear;
  el("saveResults").onclick=()=>download("parser-comparison.json",result);
  el("saveActual").onclick=()=>download("example-readings.json",sample);
  el("saveTemplate").onclick=()=>download("blank-readings.json",base?.template);
  load(null,true,true);
})();
