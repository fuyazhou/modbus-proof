"use strict";
// No device I/O. The digest binds an observation set to a file, not to its author.
const DecoderGate = (() => {
  const node = typeof module !== "undefined" && module.exports;
  const engine = node ? require("./core.js") : Proof;
  const math = node ? require("./decimal.js") : DecimalProof;
  const subtle = node ? require("node:crypto").webcrypto.subtle : globalThis.crypto?.subtle;
  const accepted = new WeakSet();
  function check(ok, message) {
    if (!ok) throw Error(message);
  }
  function text(bytes) {
    check(bytes instanceof Uint8Array && bytes.byteLength>0 && bytes.byteLength<=engine.limit,
      "Choose a nonempty UTF-8 JSON file up to 4 MiB.");
    try { return new TextDecoder("utf-8",{fatal:true}).decode(bytes); }
    catch { throw Error("The file contains invalid UTF-8."); }
  }
  function exact(obj, keys) {
    return obj!==null && typeof obj==="object" && !Array.isArray(obj)
      && Object.keys(obj).length===keys.length && keys.every(k=>Object.hasOwn(obj,k));
  }
  function label(x) {
    return typeof x==="string" && x.trim()!=="" && x.length<=200 &&
      !/[\p{Cc}\p{Cf}\p{Cs}\p{Zl}\p{Zp}\uFFFE\uFFFF]/u.test(x);
  }
  function lock(obj) {
    if (obj!==null && typeof obj==="object" && !Object.isFrozen(obj)) {
      Object.values(obj).forEach(lock);
      Object.freeze(obj);
    }
    return obj;
  }
  async function fingerprint(bytes) {
    const hash=await subtle.digest("SHA-256",bytes);
    return Array.from(new Uint8Array(hash), b=>b.toString(16).padStart(2,"0")).join("");
  }
  async function baseline(bytes) {
    check(subtle,"File fingerprints require Web Crypto. Open the HTTPS site or use the local CLI.");
    const suite=engine.parse(text(bytes));
    check(label(suite.name)&&suite.cases.every(c=>label(c.unit)&&label(c.name)),
      "Use visible text in the suite name, point names and engineering units.");
    const reference=engine.run(suite);
    const sha256=await fingerprint(bytes);
    const template={schema:"modbus-observations/1",suiteSha256:sha256,run:"Run A",
      readings:suite.cases.map(({id,unit})=>({id,unit,value:null}))};
    const base=lock({suite,reference,sha256,template});
    accepted.add(base);
    return base;
  }
  function compare(base,bytes) {
    check(accepted.has(base),"Load an original suite before comparing.");
    const actual=engine.parseJSON(text(bytes));
    check(exact(actual,["schema","suiteSha256","run","readings"]) &&
      actual.schema==="modbus-observations/1","Use a modbus-observations/1 file with only schema, suiteSha256, run and readings.");
    check(actual.suiteSha256===base.sha256,"Suite fingerprint mismatch. Use the exact baseline file for this run.");
    check(label(actual.run),"Supply a visible run name of 1 to 200 characters.");
    check(Array.isArray(actual.readings)&&actual.readings.length<=1000,"Supply up to 1,000 readings.");
    const readings=new Map();
    for(const [i,r] of actual.readings.entries()) {
      const line="Reading "+(i+1)+" · ";
      check(exact(r,["id","value","unit"]),"Use only id, value and unit for reading "+(i+1)+".");
      check(typeof r.id==="string"&&/^[A-Za-z0-9._-]{1,100}$/.test(r.id),line+"Invalid case ID.");
      check(!readings.has(r.id), line+"Duplicate case ID.");
      check(label(r.unit),line+"Supply an engineering unit.");
      check(r.value===null||Number.isFinite(r.value),line+"Value must be a finite JSON number or null.");
      readings.set(r.id,r);
    }
    const rows=[];
    const summary={total:base.suite.cases.length,passed:0,failed:0,missing:0,extra:0,blocked:0,warnings:0};
    for(const [i,c] of base.suite.cases.entries()) {
      const ref=base.reference.results[i], r=readings.get(c.id);
      readings.delete(c.id);
      const row={id:c.id,name:c.name,unit:c.unit,expected:c.expected,tolerance:c.tolerance,
        actual:r?.value??null,actualUnit:r?.unit??null,delta:null,status:"",reason:""};
      if (ref.warning) {row.warning=ref.warning;summary.warnings++;}
      if (!ref.pass) {
        row.status="BLOCKED";row.reason="Baseline failed. "+ref.errors.join(" ");
        summary.blocked++;
      } else if(!r||r.value===null) {
        row.status="MISSING";row.reason=r?"No value supplied.":"Case ID absent from run.";
        summary.missing++;
      } else if(r.unit!==c.unit) {
        row.status="FAIL";row.reason="Engineering unit mismatch.";
        summary.failed++;
      } else {
        const comparison=math.compare(r.value,1,c.expected,c.tolerance);
        row.delta=comparison.exactDelta??comparison.delta;
        if (comparison.within) {
          row.status="PASS";row.reason="Within tolerance.";summary.passed++;
        } else {
          row.status="FAIL";row.reason="Reported value outside tolerance.";summary.failed++;
        }
      }
      rows.push(row);
    }
    for(const r of readings.values()) {
      rows.push({id:r.id,name:null,unit:null,expected:null,tolerance:null,actual:r.value,
        actualUnit:r.unit,delta:null,status:"EXTRA",reason:"Case ID absent from baseline."});
      summary.extra++;
    }
    const status=summary.blocked||summary.missing||summary.extra?"HOLD":summary.failed?"FAIL":"PASS";
    return {schema:"modbus-comparison/1",run:actual.run,suiteSha256:base.sha256,status,summary,rows};
  }
  async function report(base,bytes) {
    const result=compare(base,bytes);
    result.observationsSha256=await fingerprint(bytes);
    result.scope="Supplied positive readings only. Parser execution, fault rejection and device compatibility are unverified.";
    return result;
  }
  return Object.freeze({baseline,compare,report});
})();
if(typeof module!=="undefined")module.exports=DecoderGate;
