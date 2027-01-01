import {createReadStream} from "node:fs";
import {stat} from "node:fs/promises";
import Gate from "./docs/observations.js";

const usage = "Usage: node observations.mjs SUITE.json --template\n" +
  "       node observations.mjs SUITE.json ACTUAL.json [--json|--junit]";
const limit = 4 * 1024 * 1024;

async function readInput(path) {
  const info = await stat(path);
  if (!info.isFile() || info.size > limit) throw Error("Use a regular file up to 4 MiB.");
  // The inclusive end allows detection of a file growing past the limit.
  const chunks = [];
  for await (const chunk of createReadStream(path,{end:limit})) chunks.push(chunk);
  const bytes = Buffer.concat(chunks);
  if (bytes.length > limit) throw Error("File exceeds 4 MiB.");
  return bytes;
}

function detail(row) {
  const actual = row.actual == null ? "missing" : row.actual + " " + row.actualUnit;
  const expected = row.expected == null ? "" : " · expected " + row.expected + " ± " + row.tolerance + " " + row.unit;
  return actual + expected + (row.reason ? " · " + row.reason : "");
}

function human({status,run,summary,rows}) {
  const {total,passed,failed,missing,extra,blocked,warnings} = summary;
  return [
    `${status} · ${run} · ${passed}/${total} passed · ${failed} failed · ${missing} missing · ${extra} extra · ${blocked} blocked · ${warnings} warnings`,
    ...rows.filter(r=>r.warning).map(r=>`REVIEW ${r.id} · ${r.warning}`),
    ...rows.filter(r=>r.status!=="PASS").map(r=>`${r.status} ${r.id} · ${detail(r)}`)
  ].join("\n");
}

const entities = {"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&apos;"};
function xml(value) {
  return String(value)
    .replace(/[^\t\n\r\u0020-\uD7FF\uE000-\uFFFD\u{10000}-\u{10FFFF}]/gu,"\uFFFD")
    .replace(/[&<>"']/g,c=>entities[c]);
}

function junit({status,run,suiteSha256,observationsSha256,scope,summary,rows}) {
  // Skipped tests can leave CI green with missing evidence. Fail every incomplete row.
  let failures = rows.filter(r=>r.status!=="PASS").length;
  const tests = rows.map(row=>{
    const name = row.id + (row.name ? " · " + row.name : "");
    const start = `  <testcase classname="ModbusProof" name="${xml(name)}"`;
    const warning = row.warning ? `<system-out>${xml(row.warning)}</system-out>` : "";
    if (row.status==="PASS") return warning ? start + ">" + warning + "</testcase>" : start + "/>";
    return `${start}><failure type="${xml(row.status)}" message="${xml(row.reason || row.status)}">${xml(detail(row))}</failure>${warning}</testcase>`;
  });
  if (status!=="PASS" && failures===0) {
    failures++;
    tests.push(`  <testcase classname="ModbusProof" name="Run verdict"><failure message="${xml(status)}"/></testcase>`);
  }
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    `<testsuite name="${xml(run)}" tests="${tests.length}" failures="${failures}" errors="0" skipped="0">`,
    "  <properties>",
    `    <property name="status" value="${xml(status)}"/>`,
    `    <property name="suiteSha256" value="${xml(suiteSha256)}"/>`,
    `    <property name="observationsSha256" value="${xml(observationsSha256)}"/>`,
    `    <property name="scope" value="${xml(scope)}"/>`,
    `    <property name="warnings" value="${xml(summary.warnings)}"/>`,
    "  </properties>",
    ...tests,
    "</testsuite>"
  ].join("\n");
}

async function main(args) {
  const [suite,actual,format] = args;
  const template = actual==="--template";
  if (!suite || suite.startsWith("-") || !actual || (template ? args.length!==2 :
      actual.startsWith("-") || !(args.length===2 || (args.length===3 && ["--json","--junit"].includes(format)))))
    throw Error(usage);
  const base = await Gate.baseline(await readInput(suite));
  if (template) {
    if (!base.reference.pass) {
      console.error("HOLD · Reference replay failed. Check the suite before collecting readings.");
      return 1;
    }
    console.log(JSON.stringify(base.template,null,2));
    return 0;
  }
  const report = await Gate.report(base,await readInput(actual));
  console.log(format==="--json" ? JSON.stringify(report,null,2) : format==="--junit" ? junit(report) : human(report));
  return report.status==="PASS" ? 0 : 1;
}

try {
  process.exitCode = await main(process.argv.slice(2));
} catch (error) {
  console.error(error.message);
  process.exitCode = 2;
}
