"use strict";
// One CSV record supplies one reference case and both observations.
const PairedCSV = (() => {
  const node = typeof module !== "undefined" && module.exports;
  const engine = node ? require("./core.js") : Proof;
  const gate = node ? require("./observations.js") : DecoderGate;
  const columns = "id,name,transport,unitId,fc,start,count,address,type,order,scale,unit,expected,tolerance,request,reply,beforeRun,beforeValue,beforeUnit,afterRun,afterValue,afterUnit".split(",");
  const reference = columns.slice(0, columns.indexOf("beforeRun"));
  const numeric = new Set(["unitId","fc","start","count","address","scale","expected","tolerance"]);

  function* records(text) {
    let pos = 0, row = 0;
    while (pos < text.length) {
      if (++row > 1001) throw Error("Include at most 1,000 CSV data rows.");
      const cells = [];
      const error = why => Error("CSV row " + row + " · " + why);
      for (;;) {
        if (cells.length === columns.length) throw error("Too many fields.");
        if (text[pos] === '"') {
          const start = ++pos;
          for (;;) {
            pos = text.indexOf('"', pos);
            if (pos < 0) throw error("Unclosed quoted field.");
            if (text[pos+1] !== '"') break;
            pos += 2;
          }
          cells.push(text.slice(start, pos++).replaceAll('""', '"'));
        } else {
          const start = pos;
          while (pos < text.length && !',\r\n"'.includes(text[pos])) pos++;
          cells.push(text.slice(start, pos));
        }
        if (pos === text.length) break;
        if (text[pos] === ",") { pos++; continue; }
        if (text[pos] === "\n") { pos++; break; }
        if (text.startsWith("\r\n", pos)) { pos += 2; break; }
        throw error("Unexpected quote, character or line ending.");
      }
      if (cells.length !== columns.length) throw error("Expected " + columns.length + " fields.");
      if (row === 1) {
        if (columns.some((key,i) => key !== cells[i])) throw error("Use the exact paired CSV header.");
      } else yield {cells, error};
    }
    if (row < 2) throw Error("Include the paired CSV header and at least one data row.");
  }

  async function parse(bytes) {
    if (!(bytes instanceof Uint8Array) || !bytes.byteLength || bytes.byteLength > engine.limit)
      throw Error("Choose a nonempty UTF-8 CSV up to 4 MiB.");
    let text;
    try { text = new TextDecoder("utf-8", {fatal:true}).decode(bytes); }
    catch { throw Error("The CSV contains invalid UTF-8."); }
    const cases = [], before = [], after = [];
    let labels;
    for (const {cells, error} of records(text)) {
      const data = Object.fromEntries(columns.map((key,i) => [key,cells[i]]));
      function number(key) {
        const token = data[key];
        // Only insert a single numeric literal. Keep the key for integerToken checks.
        if (!/^-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[Ee][+-]?\d+)?$/.test(token))
          throw error(key + " must be a JSON number without whitespace.");
        try { return engine.parseJSON('{"' + key + '":' + token + '}')[key]; }
        catch (e) { throw error(key + " · " + e.message); }
      }
      labels ??= {beforeRun:data.beforeRun, afterRun:data.afterRun};
      for (const key of ["beforeRun","afterRun"]) {
        if (!data[key].trim() || labels[key] !== data[key])
          throw error(key + " must be nonempty and identical across rows.");
      }
      function reading(side) {
        const key = side + "Value", unit = data[side + "Unit"];
        if (!unit.trim()) throw error("Supply " + side + "Unit even for a missing value.");
        return {id:data.id, value:data[key] === "" ? null : number(key), unit};
      }
      cases.push(Object.fromEntries(reference.map(key => [key,numeric.has(key) ? number(key) : data[key]])));
      before.push(reading("before"));
      after.push(reading("after"));
    }
    const encode = value => new TextEncoder().encode(JSON.stringify(value));
    const suite = encode({version:1, name:"Paired CSV reference", cases});
    if (suite.byteLength > engine.limit)
      throw Error("Generated reference exceeds 4 MiB. Use fewer CSV rows or shorter fields.");
    const base = await gate.baseline(suite);
    function observations(run, readings) {
      const bytes = encode({...base.template, run, readings});
      gate.compare(base, bytes);
      return bytes;
    }
    return [suite, observations(labels.beforeRun, before), observations(labels.afterRun, after)];
  }
  return Object.freeze({parse});
})();
if (typeof module !== "undefined") module.exports = PairedCSV;
