import {createReadStream,realpathSync} from "node:fs";
import {stat} from "node:fs/promises";
import {pathToFileURL} from "node:url";
import Proof from "./docs/core.js";
import revision from "./docs/revisions.js";
export const {compareRuns}=revision;

async function readInput(path) {
  const info = await stat(path);
  if (!info.isFile() || !info.size || info.size > Proof.limit) throw Error("Invalid input file.");
  const chunks = [];
  // Inclusive end reads one excess byte if the file grows after stat.
  for await (const chunk of createReadStream(path, {end:Proof.limit})) chunks.push(chunk);
  return Buffer.concat(chunks);
}

async function main(args) {
  if (args.length !== 3 || args.some(path => !path || path.startsWith("-"))) {
    console.error("Usage: node revisions.mjs SUITE.json BEFORE.json AFTER.json");
    return 3;
  }
  let inputs;
  try {
    inputs = await Promise.all(args.map(readInput));
  } catch {
    console.error("Use three readable, nonempty regular files up to 4 MiB each.");
    return 3;
  }
  const result = await compareRuns(...inputs);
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
