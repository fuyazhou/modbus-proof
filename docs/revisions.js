"use strict";
const RevisionGate = (() => {
const node=typeof module!=="undefined" && module.exports;
const engine=node?require("./core.js"):Proof;
const Gate=node?require("./observations.js"):DecoderGate;

function transition(previous, current) {
  if (!previous || !current || previous.warning || current.warning) return "UNRESOLVED";
  switch (previous.status + "/" + current.status) {
    case "FAIL/PASS": return "RECOVERED";
    case "PASS/FAIL": return "REGRESSED";
    case "FAIL/FAIL": return "STILL_FAILING";
    case "PASS/PASS": return "WITHIN";
    default: return "UNRESOLVED";
  }
}

function snapshot(bytes) {
  if (!(bytes instanceof Uint8Array) || !bytes.byteLength || bytes.byteLength > engine.limit)
    throw Error("Expected nonempty input up to 4 MiB.");
  return new Uint8Array(bytes);
}

async function compareRuns(suiteBytes, beforeBytes, afterBytes) {
  // Capture all three byte sequences before yielding to the caller.
  let base, before, after;
  try {
    const [suite, first, second] = [suiteBytes, beforeBytes, afterBytes].map(snapshot);
    base = await Gate.baseline(suite);
    before = await Gate.report(base, first);
    after = await Gate.report(base, second);
  } catch {
    // Parser errors can include user-supplied keys, values or labels.
    throw Error("Invalid suite or observations. Check file size, format and suite fingerprints.");
  }
  const visible = label => label.normalize("NFKC").trim().replace(/\s+/gu, " ");
  if (before.observationsSha256 === after.observationsSha256 || visible(before.run) === visible(after.run))
    throw Error("Supply two distinct observation files with different run labels.");

  const previous = new Map(before.rows.map(row => [row.id, row]));
  const current = new Map(after.rows.map(row => [row.id, row]));
  const counts = {RECOVERED:0, REGRESSED:0, STILL_FAILING:0, WITHIN:0, UNRESOLVED:0};
  const changes = [];
  for (const id of new Set([...previous.keys(), ...current.keys()])) {
    const change = transition(previous.get(id), current.get(id));
    changes.push({id, transition:change});
    counts[change]++;
  }
  const status = counts.UNRESOLVED ? "HOLD" : after.summary.failed ? "FAIL" : "PASS";
  return {schema:"modbus-revisions/1", status, scope:after.scope, suiteSha256:base.sha256,
    before, after, changes, counts};
}

return Object.freeze({compareRuns});
})();
if(typeof module!=="undefined")module.exports=RevisionGate;
