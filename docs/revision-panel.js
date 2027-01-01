"use strict";
(() => {
  const $=id=>document.getElementById(id);
  const names=["suite","before","after"], buttons=["saveSuite","saveBefore","saveAfter"];
  const headers=Array.from(document.querySelectorAll("thead th"),n=>n.textContent);
  let files=[], report=null, generation=0, demo=false;
  function download(name,bytes) {
    const link=document.createElement("a");
    link.href=URL.createObjectURL(new Blob([bytes],{type:"application/json"}));
    link.download=name+".json";
    link.click();
    setTimeout(()=>URL.revokeObjectURL(link.href),30000);
  }
  function status(value,message) {
    $("status").textContent=value;
    $("status").closest(".score").dataset.verdict=value.split(" ")[0];
    $("counts").textContent=message;
  }
  function element(tag,txt) {
    const n=document.createElement(tag); n.textContent=txt; return n;
  }
  function add(tr,txt,note) {
    const cell=tr.insertCell();
    cell.dataset.label=headers[cell.cellIndex];
    cell.append(element("strong",txt));
    if(note)cell.append(element("small",note));
  }
  function observed(tr,row) {
    if(!row)return add(tr,"—","Absent");
    const text=row.actual===null?"—":row.actual+" "+row.actualUnit;
    add(tr,text,row.status==="PASS"?"Within tolerance":row.reason);
  }
  function show(result) {
    const {before,after,changes,counts,status:verdict}=result;
    const previous=new Map(before.rows.map(r=>[r.id,r]));
    const current=new Map(after.rows.map(r=>[r.id,r]));
    const tbody=document.createDocumentFragment();
    for(const {id,transition} of changes) {
      const old=previous.get(id), next=current.get(id), ref=old||next;
      const tr=document.createElement("tr");
      tr.dataset.change=transition;
      add(tr,ref.name??"Extra ID",id);
      add(tr,ref.expected===null?"—":ref.expected+" "+ref.unit,
        ref.warning||(ref.tolerance===null?"No reference":"± "+ref.tolerance));
      observed(tr,old); observed(tr,next);
      add(tr,transition);
      tbody.append(tr);
    }
    $("rows").replaceChildren(tbody);
    const countSummary=Object.entries(counts).filter(([,v])=>v)
      .map(([k,v])=>v+" "+k.toLowerCase().replaceAll("_"," ")).join(" · ");
    status(verdict+" · After run",countSummary);
    $("lesson").textContent=demo?
      "The bytes FF 85 represent −123 counts. The unsigned reader reports 6541.3 °C instead of −12.3 °C. Both readers agree on the warm control.":
      "Before: "+before.run+"   →   After: "+after.run;
    $("hashes").replaceChildren(...[["Suite",result.suiteSha256],["Before",before.observationsSha256],
      ["After",after.observationsSha256]].map(([k,v])=>element("code",k+" · "+v)));
    report=result;
    $("results").hidden=false;
    $("reverse").disabled=$("export").disabled=false;
    filter();
  }
  function filter() {
    if(!report)return;
    const hide=$("issuesOnly").checked;
    $("rows").classList.toggle("hideWithin",hide);
    const n=report.changes.length-(hide?report.counts.WITHIN:0);
    $("summary").textContent=n+" of "+report.changes.length+" cases shown";
    $("empty").hidden=!!n;
  }
  async function refresh() {
    const token=++generation;
    report=null;
    $("results").hidden=$("error").hidden=$("empty").hidden=true;
    $("reverse").disabled=$("export").disabled=true;
    $("issuesOnly").checked=$("fingerprint").open=false;
    for(const id of ["error","rows","hashes","summary","lesson"])$(id).replaceChildren();
    $("mode").textContent=demo?"Synthetic example · Signed temperature":"Local files · No upload";
    names.forEach((key,i)=>{
      $(key+"Label").textContent=files[i]?.name||"No file selected";
      $(buttons[i]).hidden=!demo;
    });
    const missing=names.filter((_,i)=>!files[i]);
    if(missing.length){
      status("Waiting for files","Choose "+missing.join(", ")+" to compare.");
      return;
    }
    status("Checking files…","");
    try {
      if(files.some(f=>!f.size||f.size>Proof.limit))throw Error("Choose nonempty JSON files up to 4 MiB each.");
      const bytes=await Promise.all(files.map(async file=>new Uint8Array(await file.arrayBuffer())));
      if(token!==generation)return;
      const result=await RevisionGate.compareRuns(...bytes);
      if(token===generation)show(result);
    } catch(err) {
      if(token!==generation)return;
      status("HOLD · No report","Check the three inputs.");
      $("error").textContent=err instanceof DOMException?"Unable to read a file. Select it again.":err.message;
      $("error").hidden=false;
    }
  }
  function example() {
    demo=true;
    files=revisionExample.map((data,i)=>new File([data],["Temperature · FC04","Unsigned reader","Signed reader"][i]));
    refresh();
  }
  names.forEach((key,i)=>{
    $(key+"File").onchange=e=>{
      const file=e.target.files[0];
      if(!file)return;
      e.target.value="";
      if(demo)files=[];
      demo=false;
      files[i]=file;
      refresh();
    };
    $(buttons[i]).setAttribute("aria-label","Save "+key+".json");
    $(buttons[i]).onclick=()=>{if(demo)download(key,files[i])};
  });
  $("reverse").onclick=()=>{[files[1],files[2]]=[files[2],files[1]];refresh()};
  $("issuesOnly").onchange=filter;
  $("example").onclick=example;
  $("clear").onclick=()=>{files=[];demo=false;refresh()};
  $("export").onclick=()=>{if(report)download("decoder-comparison",JSON.stringify(report,null,2)+"\n")};
  $("print").onclick=()=>{if(report)window.print()};
  let wasOpen;
  addEventListener("beforeprint",()=>{wasOpen=$("fingerprint").open;$("fingerprint").open=true});
  addEventListener("afterprint",()=>{$("fingerprint").open=!!wasOpen});
  example();
})();
