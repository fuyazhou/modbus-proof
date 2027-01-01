import {createReadStream,realpathSync} from "node:fs";
import {stat} from "node:fs/promises";
import {pathToFileURL} from "node:url";
import Proof from "./docs/core.js";
import revision from "./docs/revisions.js";
import PairedCSV from "./docs/paired.js";
export const {compareRuns}=revision;

async function readInput(path) {
  const info = await stat(path);
  if (!info.isFile() || !info.size || info.size > Proof.limit) throw Error("Invalid input file.");
  const chunks = [];
  // Inclusive end reads one excess byte if the file grows after stat.
  for await (const chunk of createReadStream(path, {end:Proof.limit})) chunks.push(chunk);
  const bytes = Buffer.concat(chunks);
  if (!bytes.length || bytes.length > Proof.limit) throw Error("Invalid input size.");
  return bytes;
}

async function main(args) {
  const csv = args[0] === "--csv";
  const pinned = csv && args.length === 4 && args[2] === "--expect-suite" && /^[a-f0-9]{64}$/.test(args[3]);
  const paths = csv ? args.slice(1, pinned ? 2 : undefined) : args;
  if (paths.length !== (csv ? 1 : 3) || paths.some(path => !path || path.startsWith("-"))) {
    console.error("Usage: node revisions.mjs SUITE.json BEFORE.json AFTER.json");
    console.error("       node revisions.mjs --csv PAIRED.csv [--expect-suite SHA256]");
    return 3;
  }
  let inputs;
  try {
    inputs = await Promise.all(paths.map(readInput));
  } catch {
    console.error(csv ? "Use one readable, nonempty regular CSV file up to 4 MiB."
      : "Use three readable, nonempty regular files up to 4 MiB each.");
    return 3;
  }
  if (csv) inputs = await PairedCSV.parse(inputs[0]);
  const result = await compareRuns(...inputs);
  if (pinned && result.suiteSha256 !== args[3])
    throw Error("Reference mismatch. Check case coverage, order and reference fields.");
  console.log(JSON.stringify(result, null, 2));
  return {PASS:0, FAIL:1, HOLD:2}[result.status];
}

function isEntry() {
  if (!process.argv[1]) return false;
  if (pathToFileURL(process.argv[1]).href === import.meta.url) return true;
  try {return pathToFileURL(realpathSync(process.argv[1])).href === import.meta.url}
  catch {return false}
}

if (isEntry()) {
  try {
    process.exitCode = await main(process.argv.slice(2));
  } catch (error) {
    console.error(error.message);
    process.exitCode = 3;
  }
}
