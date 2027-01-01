"use strict";
// Classic script so the same code works from file:// and in Node.
const Proof = (() => {
  const decimal = typeof module!=="undefined" && module.exports ? require("./decimal.js") : DecimalProof;
  const limit = 4 * 1024 * 1024;
  const fields = "id name unitId fc start count address type order scale unit expected tolerance request reply".split(" ");
  const widths = new Map([["uint16",1],["int16",1],["uint32",2],["int32",2],["float32",2]]);
  const hex = bytes => Array.from(bytes, x => x.toString(16).toUpperCase().padStart(2,"0")).join(" ");
  const word = x => [x >> 8, x & 255];
  function crc(bytes) {
    let r = 65535;
    for (const x of bytes) {
      r ^= x;
      for (let i=0; i<8; i++) r = (r >>> 1) ^ ((r & 1) ? 0xA001 : 0);
    }
    return [r & 255, r >> 8];
  }
  const frame = bytes => hex([...bytes, ...crc(bytes)]);
  const frameBytes = s => {
    if (typeof s !== "string" || s.length > 2048) return [];
    if (s.includes(":")) {
      const parts=s.trim().split(":");
      if (!parts.every(token=>/^[a-f\d]{2}$/i.test(token))) return [];
      return parts.map(x=>parseInt(x,16));
    }
    return bytes(s);
  };
  const bytes = s => {
    if (typeof s !== "string" || s.length > 2048) return [];
    if (/^\s*0x/i.test(s)) {
      const parts=s.trim().split(/\s+/);
      if (!parts.every(token=>/^0x[a-f\d]{2}$/i.test(token))) return [];
      return parts.map(x=>parseInt(x.slice(2),16));
    }
    if (!/^\s*(?:[a-f\d]{2}\s*)+$/i.test(s)) return [];
    return s.match(/[a-f\d]{2}/gi).map(x=>parseInt(x,16));
  };
  const label = s => typeof s === "string" && s.length <= 200 && s.trim() !== "" && !/[\x00-\x1f\x7f\u202a-\u202e\u2066-\u2069]/.test(s);
  function exact(obj, keys) {
    return obj && typeof obj === "object" && !Array.isArray(obj) &&
      Object.keys(obj).length === keys.length && keys.every(k=>Object.hasOwn(obj,k));
  }
  function validate(suite) {
    if (!exact(suite, ["version","name","cases"]) || suite.version !== 1 || !label(suite.name))
      throw Error("Use a version 1 suite with name and cases only.");
    if (!Array.isArray(suite.cases) || !suite.cases.length || suite.cases.length>1000)
      throw Error("Include 1 to 1,000 cases.");
    const ids = new Set();
    for (const [i,c] of suite.cases.entries()) {
      const check = (ok, why) => { if (!ok) throw Error("Case "+(i+1)+" · "+why); };
      const optional = ["invalid","transport"].filter(k=>c && Object.hasOwn(c,k));
      check(exact(c,[...fields,...optional]), "Required keys (invalid and transport are optional) — "+fields.join(", "));
      check(!Object.hasOwn(c,"transport") || ["rtu","tcp"].includes(c.transport), "transport must be rtu or tcp.");
      const tcp = c.transport==="tcp";
      check(typeof c.id==="string" && /^[A-Za-z0-9._-]{1,100}$/.test(c.id) && !ids.has(c.id),"Missing, invalid or duplicate id.");
      ids.add(c.id);
      check(label(c.name) && label(c.unit),"Supply a point name and engineering unit.");
      for (const [key,min,max] of [["unitId",tcp?0:1,tcp?255:247],["fc",3,4],["start",0,65535],["count",1,125],["address",0,65535]])
        check(Number.isInteger(c[key]) && c[key]>=min && c[key]<=max,key+" must be an integer from "+min+" to "+max+".");
      const width = widths.get(c.type);
      check(width && (width===1?["AB","BA"]:["ABCD","CDAB","BADC","DCBA"]).includes(c.order),"Invalid type or byte order.");
      if (Object.hasOwn(c,"invalid")) check(Array.isArray(c.invalid) && c.invalid.length<=256 && c.invalid.every(x=>
        typeof x==="string" && x.length===width*4 && /^[a-f0-9]+$/i.test(x)), "Reserved patterns must be an array of up to 256 full-width hex strings.");
      check(c.start+c.count<=65536 && c.address>=c.start && c.address+width<=c.start+c.count,"Point or block outside the requested register range.");
      check(Number.isFinite(c.scale) && c.scale!==0 && Number.isFinite(c.expected) && Number.isFinite(c.tolerance) && c.tolerance>=0,"Require finite expected value, nonzero scale and nonnegative tolerance.");
      for (const key of ["request","reply"]) check(typeof c[key]==="string" && c[key].length<=2048 && c[key].trim(), "Supply "+key+" hex, including "+(tcp?"MBAP":"CRC")+" (up to 2,048 characters).");
    }
    return suite;
  }
  // Check decimal syntax before conversion can round a fractional address to an integer.
  function integerToken(key, token) {
    if (!["version","unitId","fc","start","count","address"].includes(key)) return true;
    const [mantissa, exponent="0"] = token.toLowerCase().split("e");
    const decimals = (mantissa.split(".")[1]||"").length - Number(exponent);
    return decimals<=0 || !/[1-9]/.test(mantissa.replace(".","").slice(-decimals));
  }
  function parse(text) {
    if (new TextEncoder().encode(text).length > limit) throw Error("Suite exceeds 4 MiB.");
    return validate(parseJSON(text));
  }
  function parseJSON(text) {
    // Reject ambiguous duplicate keys, including escaped spellings, before use.
    let suite;
    try { suite = JSON.parse(text); } catch { throw Error("Invalid JSON. Check quotes, commas and brackets."); }
    const stack = [];
    let field;
    for (const [token] of text.matchAll(/"(?:[^"\\]|\\.)*"\s*:?|[{}]|-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?/g)) {
      if (token==="{") stack.push(new Set());
      else if (token==="}") stack.pop();
      else if (token.endsWith(":")) {
        const key = JSON.parse(token.slice(0,-1));
        if (stack.at(-1).has(key)) throw Error("Duplicate JSON field.");
        stack.at(-1).add(key);
        field = key;
      } else if (!token.startsWith('"')) {
        if (!integerToken(field,token)) throw Error(field+" must be an integer.");
        if (Number(token)===0 && /[1-9]/.test(token.split(/[eE]/)[0])) throw Error("Numeric underflow.");
        if (!decimal.representable(token)) throw Error("Numeric precision loss or overflow. Use a shorter decimal.");
      }
    }
    return suite;
  }
  function inspect(c) {
    const errors = [];
    const result = {id:c.id, pass:false, errors};
    const tcp = c.transport==="tcp";
    const request = frameBytes(c.request), reply = frameBytes(c.reply);
    const readWord = (b,i) => b[i]*256+b[i+1];
    function compare(field, got, wanted) {
      if (got!==wanted) errors.push(field+" — got "+got+", expected "+wanted+".");
    }
    // Both transports carry a unit byte followed by the same read PDU.
    function payload(key,adu) {
      const min = tcp?9:5, max = tcp?260:256;
      if (adu.length<min || adu.length>max) {
        const hint = !adu.length && c[key.toLowerCase()].includes(":")
          ? " For colon-separated bytes, use AA:BB:CC without spaces, prefixes or log text." : "";
        errors.push(key+" — use "+min+"–"+max+" whole hex bytes."+hint);
        return [];
      }
      if (tcp) {
        compare(key+" MBAP protocol ID",readWord(adu,2),0);
        compare(key+" MBAP length",readWord(adu,4),adu.length-6);
      } else compare(key+" CRC",hex(adu.slice(-2)),hex(crc(adu.slice(0,-2))));
      const b = tcp?adu.slice(6):adu.slice(0,-2);
      compare(key+" unit",b[0],c.unitId);
      if (key==="Reply" && b[1]===(c.fc|128)) {
        compare("Exception length",adu.length,min);
        errors.push("Exception code 0x"+hex([b[2]])+".");
      } else compare(key+" function",b[1],c.fc);
      return b;
    }
    const tx = payload("Request",request), rx = payload("Reply",reply);
    if (tcp && request.length>=7 && reply.length>=7) {
      const id = readWord(request,0);
      compare("Reply transaction ID",readWord(reply,0),id);
      if (readWord(reply,0)===id) result.transactionId = id;
    }
    compare("Request length",request.length,tcp?12:8);
    if (tx.length===6) {
      compare("Start",readWord(tx,2),c.start);
      compare("Register count",readWord(tx,4),c.count);
    }
    if (rx.length && !(rx[1]&128)) {
      compare("Reply byte count",rx[2],2*c.count);
      compare("Reply length",reply.length,(tcp?9:5)+2*c.count);
    }
    if (errors.length) return result;
    const offset = 3+2*(c.address-c.start);
    const data = rx.slice(offset,offset+c.order.length);
    const canonical = Array.from("ABCD".slice(0,data.length), x=>data[c.order.indexOf(x)]);
    const view = new DataView(Uint8Array.from(canonical).buffer);
    const reader = {uint16:"getUint16",int16:"getInt16",uint32:"getUint32",int32:"getInt32",float32:"getFloat32"}[c.type];
    const raw = view[reader](0,false);
    const comparison = Number.isFinite(raw) ? decimal.compare(raw,c.scale,c.expected,c.tolerance) : null;
    const value = comparison?.value;
    result.wire = hex(data);
    result.canonical = hex(canonical);
    if (c.invalid?.some(x=>x.toUpperCase()===result.wire.replaceAll(" ",""))) errors.push("Reserved wire value. Reading unavailable.");
    else if (!Number.isFinite(value) || (raw!==0 && value===0)) errors.push("Non-finite or underflowed reading.");
    else {
      result.raw = raw;
      result.value = value;
      const {delta,within,exactValue,exactDelta} = comparison;
      if (Number.isFinite(delta)) result.delta = delta;
      if (exactValue!=null) result.exactValue = exactValue;
      if (exactDelta!=null) result.exactDelta = exactDelta;
      if (c.type==="float32" && raw!==0 && Math.abs(raw)<2**-126)
        result.warning = "Subnormal float32. Verify word order against a known nonzero reference.";
      else if (raw===0 && data.every(x=>x===0))
        result.warning = "All data bytes are zero. This sample cannot distinguish byte orders.";
      if (!within) errors.push("Value outside tolerance. Check the point offset, byte order and scale.");
    }
    result.pass = !errors.length;
    return result;
  }
  function run(suite) {
    const results = validate(suite).cases.map(inspect);
    const passed = results.filter(r=>r.pass).length;
    return {engine:"Modbus Proof 1.2", suite, pass:passed===results.length, passed, failed:results.length-passed, results};
  }
  // Repeated samples at one address do not consume additional review points.
  function needsCustomReview(suite) {
    const points=new Set();
    for(const c of suite.cases) {
      if(c.transport==="tcp") return true;
      points.add([c.unitId,c.fc,c.address,c.type,c.order,c.scale,c.unit].join(":"));
      if(points.size>10) return true;
    }
    return false;
  }
  return {limit,parse,parseJSON,run,bytes,frameBytes,frame,word,integerToken,needsCustomReview};
})();
if (typeof module !== "undefined") module.exports = Proof;
