import test from "node:test";
import assert from "node:assert/strict";
import {spawnSync} from "node:child_process";
import {mkdtempSync, readFileSync, rmSync, writeFileSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {fileURLToPath} from "node:url";
import PairedCSV from "../docs/paired.js";
import {compareRuns} from "../revisions.mjs";

const cli = fileURLToPath(new URL("../revisions.mjs", import.meta.url));
const example = name => fileURLToPath(new URL("../examples/temperature/" + name, import.meta.url));
const sample = readFileSync(example("paired.csv"), "utf8");

function run(code, ...args) {
  const {status, stdout, stderr} = spawnSync(process.execPath, [cli, ...args], {encoding:"utf8"});
  assert.equal(status, code, stderr);
  if (code === 3) {
    assert.equal(stdout, "");
    assert.ok(stderr);
    assert.doesNotMatch(stderr, /private-paired|secret/);
    return;
  }
  assert.equal(stderr, "");
  return JSON.parse(stdout);
}

function temporaryDirectory(t) {
  const dir = mkdtempSync(join(tmpdir(), "private-paired-"));
  t.after(() => rmSync(dir, {recursive:true, force:true}));
  return dir;
}

test("paired temperature data reproduces the JSON cases, readings and verdict", async () => {
  const inputs = await PairedCSV.parse(Buffer.from(sample));
  const [suite, before, after] = inputs.map(bytes => JSON.parse(Buffer.from(bytes)));
  const original = name => JSON.parse(readFileSync(example(name + ".json")));
  assert.deepEqual(suite.cases, original("suite").cases);
  for (const [run, name] of [[before,"before"], [after,"after"]]) {
    assert.equal(run.run, original(name).run);
    assert.deepEqual(run.readings, original(name).readings);
  }
  const report = run(0, "--csv", example("paired.csv"));
  assert.deepEqual(report, await compareRuns(...inputs));
  assert.deepEqual(report.changes, [{id:"cold",transition:"RECOVERED"}, {id:"warm",transition:"WITHIN"}]);
});

test("paired CLI reports a regression and gives missing evidence priority", t => {
  const path = join(temporaryDirectory(t), "test.csv");
  const regression = sample.replace("Signed reader,21.7", "Signed reader,20");
  writeFileSync(path, regression);
  assert.equal(run(1, "--csv", path).counts.REGRESSED, 1);
  const missing = regression.replace("6541.3", "");
  writeFileSync(path, missing);
  const report = run(2, "--csv", path);
  assert.equal(report.status, "HOLD");
  assert.equal(report.before.rows[0].actual, null);
  assert.equal(report.counts.UNRESOLVED, 1);
  assert.equal(report.counts.REGRESSED, 1);
  assert.equal(readFileSync(path, "utf8"), missing);
});

test("paired CLI rejects incorrect arguments, unreadable files and invalid CSV privately", t => {
  const dir = temporaryDirectory(t);
  const path = join(dir, "secret.csv");
  for (const args of [[], [dir], [path], ["--csv"], [path, path], [path, path, path]])
    run(3, "--csv", ...args);
  for (const data of ["", Buffer.alloc(4194305), Buffer.from([255]), "secret",
    sample.replace("Unsigned reader", "secret"),
    sample.replace("6541.3,°C", ","), sample.replace("6541.3", "secret"),
    sample.replaceAll("Signed reader", "Unsigned reader")]) {
    writeFileSync(path, data);
    run(3, "--csv", path);
  }
});

test("a pinned CSV permits changed readings and rejects a smaller passing subset", t => {
  const file = join(temporaryDirectory(t), "candidate.csv");
  const approved = run(0, "--csv", example("paired.csv")).suiteSha256;
  const args = ["--csv", file, "--expect-suite", approved];
  writeFileSync(file, sample.replace("Signed reader,-12.3", "Signed reader,0"));
  run(1, ...args);
  writeFileSync(file, sample.split("\n").filter(line => !line.startsWith("cold,")).join("\n"));
  run(0, "--csv", file);
  run(3, ...args);
  run(3, "--csv", file, "--expect-suite", "");
  run(3, "--csv", file, "--expect-suite", "x".repeat(64));
});
