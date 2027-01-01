import {createReadStream} from "node:fs";
import decimal from "./docs/decimal.js";
import proof from "./docs/core.js";
async function readDevices(path) {
  const chunks = [];
  let size = 0;
  for await (const chunk of createReadStream(path)) {
    size += chunk.length;
    if (size > 16*1024*1024) throw Error("Device profiles exceed 16 MiB.");
    chunks.push(chunk);
  }
  const text = new TextDecoder("utf-8",{fatal:true}).decode(Buffer.concat(chunks,size));
  return proof.parseJSON(text);
}
function tcpFrame(bytes) {
  // Length includes the unit identifier. Both synthetic ADUs use transaction 1.
  const adu = [0,1,0,0,...proof.word(bytes.length),...bytes];
  return Buffer.from(adu).toString("hex").toUpperCase().match(/../g).join(" ");
}
try {
  const args = process.argv.slice(2);
  if (args.length!==1 && !(args.length===3 && args[1]==="--transport" && ["rtu","tcp","all"].includes(args[2])))
    throw Error("Usage: node pack.mjs data/devices.json [--transport tcp|rtu|all] > suite.json");
  const transport = args[2] ?? "rtu";
  const label = transport==="all" ? "RTU and TCP" : transport.toUpperCase();
  const reason = transport==="rtu" ? "TCP or unconfirmed RTU" : transport==="tcp" ? "RTU or unconfirmed TCP" : "unconfirmed transport";
  const devices = await readDevices(args[0]);
  if (!Array.isArray(devices)) throw Error("Expected a DEVICES array.");
  const cases = [];
  let unsupported=0, missing=0;
  for (const d of devices) {
    if (!d || typeof d!=="object" || Array.isArray(d)) throw Error("Expected a device profile object.");
    if (!["rtu","tcp"].includes(d.transport) || (transport!=="all" && d.transport!==transport)) { unsupported++; continue; }
    if (d.point===null) { missing++; continue; }
    const {name,unit,fc,address,type,order,scale,raw,value} = d.point;
    const data = proof.bytes(raw);
    if (![2,4].includes(data.length) || data.length!==order?.length || !Number.isFinite(value) || !value ||
        ![d.manufacturer,d.model,name].every(s=>typeof s==="string" && s.trim()))
      throw Error("Incomplete point for "+d.slug);
    const count = data.length/2;
    const tcp = d.transport==="tcp";
    // Sunny WebBox §3.4.1 reserves 1 for the gateway and 2 for plant parameters.
    const unitId=tcp && d.manufacturer==="SMA" && d.revision==="WEBBOX_MODBUS-TB-EN-19 v1.9" ? 3 : 1;
    const frame = tcp ? tcpFrame : proof.frame;
    const tolerance=decimal.compare(Math.abs(value),type==="float32"?1e-6:1e-14,0,0).value;
    if (!tolerance) throw Error("Generated tolerance underflow for "+d.slug);
    cases.push({id:d.slug,...(tcp ? {transport:"tcp"} : {}),name:[d.manufacturer,d.model,name].join(" · "),unitId,fc,start:address,count,address,type,order,scale,unit,
      invalid:d.point.invalid,expected:value,tolerance,
      request:frame([unitId,fc,...proof.word(address),0,count]),reply:frame([unitId,fc,data.length,...data])});
  }
  if (!cases.length) throw Error("No eligible cases. Skipped "+unsupported+" for "+reason+" and "+missing+" without points.");
  const json = JSON.stringify({version:1,name:"Synthetic "+label+" examples · "+(transport==="rtu"?"Unit 1 is illustrative":"Illustrative unit IDs"),cases},null,2);
  const report = proof.run(proof.parse(json));
  if (!report.pass) throw Error("Check point bytes or expected readings for "+report.results.filter(r=>!r.pass).map(r=>r.id).join(", "));
  console.error(cases.length+" synthetic checks generated. "+unsupported+" skipped for "+reason+". "+missing+" "+label+" models without points skipped.");
  console.log(json);
} catch(e) {
  console.error(e.message);
  process.exitCode = 2;
}
