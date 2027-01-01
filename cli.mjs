import {readFileSync, statSync} from "node:fs";
import proof from "./docs/core.js";
try {
  const [, , file, format] = process.argv;
  if (!file || process.argv.length>4 || (format && format!=="--json"))
    throw Error("Usage: node cli.mjs suite.json [--json]");
  const info = statSync(file);
  if (!info.isFile() || info.size>proof.limit) throw Error("Use a regular file up to 4 MiB.");
  const report = proof.run(proof.parse(new TextDecoder("utf-8",{fatal:true}).decode(readFileSync(file))));
  if (format) console.log(JSON.stringify(report,null,2));
  else {
    console.log(report.suite.name);
    report.results.forEach((r,i)=>{
      const c = report.suite.cases[i];
      console.log(r.pass?"PASS":"FAIL",r.id,c.name,r.exactValue??r.value??"—",c.unit,"expected",c.expected,"±",c.tolerance,...r.errors,...(r.warning?["REVIEW",r.warning]:[]));
    });
    console.log(report.passed,"passed,",report.failed,"failed");
  }
  process.exitCode = report.pass ? 0 : 1;
} catch(e) {
  console.error(e.message);
  process.exitCode = 2;
}
