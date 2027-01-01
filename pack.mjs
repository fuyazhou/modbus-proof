import {readFileSync} from "node:fs";
import proof from "./docs/core.js";
try {
  if (process.argv.length!==3) throw Error("Usage: node pack.mjs data/devices.json > suite.json");
  const devices = JSON.parse(readFileSync(process.argv[2],"utf8"));
  if (!Array.isArray(devices)) throw Error("Expected a DEVICES array.");
  const cases = [];
  let unsupported=0, missing=0;
  for (const d of devices) {
    if (d.transport!=="rtu") { unsupported++; continue; }
    if (d.point===null) { missing++; continue; }
    const {name,unit,fc,address,type,order,scale,raw,value} = d.point;
    const data = proof.bytes(raw);
    if (!data.length || data.length!==order.length || !Number.isFinite(value) || !value || !d.manufacturer || !d.model || !name)
      throw Error("Incomplete point for "+d.slug);
    const count = data.length/2;
    cases.push({id:d.slug,name:[d.manufacturer,d.model,name].join(" · "),unitId:1,fc,start:address,count,address,type,order,scale,unit,
      invalid:d.point.invalid,expected:value,tolerance:Math.abs(value)*(type==="float32"?1e-6:1e-14),
      request:proof.frame([1,fc,...proof.word(address),0,count]),reply:proof.frame([1,fc,data.length,...data])});
  }
  if (!cases.length) throw Error("No eligible cases. Skipped "+unsupported+" for TCP or unconfirmed RTU and "+missing+" without points.");
  const json = JSON.stringify({version:1,name:"Synthetic RTU examples · Unit 1 is illustrative",cases},null,2);
  const report = proof.run(proof.parse(json));
  if (!report.pass) throw Error("Check point bytes or expected readings for "+report.results.filter(r=>!r.pass).map(r=>r.id).join(", "));
  console.error(cases.length+" synthetic checks generated. "+unsupported+" skipped for TCP or unconfirmed RTU. "+missing+" RTU models without points skipped.");
  console.log(json);
} catch(e) {
  console.error(e.message);
  process.exitCode = 2;
}
