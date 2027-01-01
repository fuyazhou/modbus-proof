"use strict";
(() => {
  const $=id=>document.getElementById(id);
  const names=["suite","before","after"], buttons=["saveSuite","saveBefore","saveAfter"];
  const headers=Array.from(document.querySelectorAll("thead th"),n=>n.textContent);
  let files=[], report=null, generation=0, demo=false, paired=false, pinned="";
  function download(name,bytes,csv=false) {
    const link=document.createElement("a");
    link.href=URL.createObjectURL(new Blob([bytes],{type:csv?"text/csv;charset=utf-8":"application/json"}));
    link.download=name+(csv?".csv":".json");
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
  function coverage() {
    $("lockbar").hidden=!paired||(!pinned&&!report);
    $("pin").hidden=!!pinned;
    $("example").disabled=$("mixed").disabled=!!pinned;
    if(pinned)$("csvHint").textContent="Open another CSV against the locked reference or clear files to start over.";
    for(const key of names)$(key+"File").disabled=!!pinned;
    $("coverage").textContent=pinned
      ?"Reference locked in this tab · "+pinned.slice(0,12)+"… · Clear files to unlock."
      :"This CSV defines its own reference. Check for omitted cases before locking it for the next import.";
  }
  $("pin").onclick=()=>{
    if(paired&&report){pinned=report.suiteSha256;coverage()}
  };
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
    status(verdict+(verdict==="HOLD"?" · Incomplete comparison":" · After run"),countSummary);
    $("lesson").textContent=demo?
      "The bytes FF 85 represent −123 counts. The unsigned reader reports 6541.3 °C instead of −12.3 °C. Both readers agree on the warm control.":
      "Before: "+before.run+"   →   After: "+after.run;
    if(counts.RECOVERED && counts.REGRESSED)
      $("lesson").textContent+=" · This change fixes some readings and breaks others. Review both groups before release.";
    $("hashes").replaceChildren(...[["Suite",result.suiteSha256],["Before",before.observationsSha256],
      ["After",after.observationsSha256]].map(([k,v])=>element("code",k+" · "+v)));
    report=result;
    for (const id of buttons) $(id).hidden=!(demo||paired);
    coverage();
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
  async function refresh(csv) {
    const token=++generation;
    report=null;
    coverage();
    $("results").hidden=$("error").hidden=$("empty").hidden=true;
    $("reverse").disabled=$("export").disabled=true;
    $("issuesOnly").checked=$("fingerprint").open=false;
    for(const id of ["error","rows","hashes","summary","lesson"])$(id).replaceChildren();
    $("mode").textContent=demo?"Synthetic example · Signed temperature":paired?"Paired CSV · Local only":"Local files · No upload";
    $("csvHint").textContent=demo?"Use one CSV or three JSON files. Your first file replaces the example.":
      paired?"Save the generated JSON files to rerun this check. Opening a JSON file starts a new set.":
      "Use three matching JSON files or replace the entire set with a paired CSV.";
    function labels() {
      names.forEach((key,i)=>{
        $(key+"Label").textContent=files[i]?.name||"No file selected";
        $(buttons[i]).hidden=true;
      });
    }
    labels();
    status("Checking files…","");
    try {
      if (csv) {
        if (!csv.size||csv.size>Proof.limit)throw Error("Choose a nonempty CSV up to 4 MiB.");
        const inputs=await PairedCSV.parse(new Uint8Array(await csv.arrayBuffer()));
        if(token!==generation)return;
        const titles=["Generated reference", ...inputs.slice(1).map(bytes=>JSON.parse(new TextDecoder().decode(bytes)).run)];
        files=inputs.map((data,i)=>new File([data],titles[i]));
        labels();
      }
      const missing=names.filter((_,i)=>!files[i]);
      if(missing.length){
        status("Waiting for files","Choose "+missing.join(", ")+" to compare.");
        return;
      }
      if(files.some(f=>!f.size||f.size>Proof.limit))throw Error("Choose nonempty JSON files up to 4 MiB each.");
      const bytes=await Promise.all(files.map(async file=>new Uint8Array(await file.arrayBuffer())));
      if(token!==generation)return;
      const result=await RevisionGate.compareRuns(...bytes);
      if(token!==generation)return;
      if(pinned&&result.suiteSha256!==pinned)
        throw Error("The CSV differs from the locked reference. Check for removed or reordered rows, changed frames, units, targets or tolerances.");
      show(result);
    } catch(err) {
      if(token!==generation)return;
      if(paired){files=[];labels()}
      status("HOLD · No report",paired?"Check the paired CSV.":"Check the three inputs.");
      $("error").textContent=err instanceof DOMException?"Unable to read a file. Select it again.":err.message;
      $("error").hidden=false;
    }
  }
  $("sampleCSV").onclick=()=>download("paired",pairedSample,true);
  $("csvFile").onchange=e=>{
    const file=e.target.files[0];
    if(!file)return;
    e.target.value="";
    demo=false;
    paired=true;
    files=[];
    return refresh(file);
  };
  function mixedExample() {
    demo=false;
    paired=true;
    files=[];
    return refresh(new File([mixedSample],"five-point.csv"));
  }
  $("mixed").onclick=mixedExample;
  function example() {
    paired=false;
    demo=true;
    files=revisionExample.map((data,i)=>new File([data],["Temperature · FC04","Unsigned reader","Signed reader"][i]));
    refresh();
  }
  names.forEach((key,i)=>{
    $(key+"File").onchange=e=>{
      const file=e.target.files[0];
      if(!file)return;
      e.target.value="";
      if(demo||paired)files=[];
      paired=false;
      demo=false;
      files[i]=file;
      refresh();
    };
    $(buttons[i]).setAttribute("aria-label","Save "+key+".json");
    $(buttons[i]).onclick=()=>{if(report&&(demo||paired)&&files[i])download(key,files[i])};
  });
  $("reverse").onclick=()=>{[files[1],files[2]]=[files[2],files[1]];refresh()};
  $("issuesOnly").onchange=filter;
  $("example").onclick=example;
  $("clear").onclick=()=>{files=[];pinned="";demo=paired=false;refresh()};
  $("export").onclick=()=>{if(report)download("decoder-comparison",JSON.stringify(report,null,2)+"\n")};
  $("print").onclick=()=>{if(report)window.print()};
  let wasOpen;
  addEventListener("beforeprint",()=>{wasOpen=$("fingerprint").open;$("fingerprint").open=true});
  addEventListener("afterprint",()=>{$("fingerprint").open=!!wasOpen});
  if(new URLSearchParams(location.search).get("demo")==="regression")mixedExample();
  else example();
})();
