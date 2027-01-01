import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {createRequire} from "node:module";
import {resolve} from "node:path";
import {pathToFileURL} from "node:url";
import {compareRuns} from "../revisions.mjs";

const args=process.argv.slice(2);
const live=args.length===1 && args[0]==="--live";
const kit=args.length===2 && args[0]==="--kit" && args[1];
if (args.length && !live && !kit)
  throw Error("Usage: node tests/revisions-browser.mjs [--live | --kit DIRECTORY]");
const url=live ? "https://fuyazhou.github.io/modbus-proof/revisions.html" :
  kit ? pathToFileURL(resolve(kit,"proof/revisions.html")).href :
  new URL("../docs/revisions.html",import.meta.url).href;
const encode=data=>Buffer.from(JSON.stringify(data));
const {chromium}=createRequire(import.meta.url)("playwright");
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH});
try {
  for (const width of [1280,320]) {
    const page=await browser.newPage({viewport:{width,height:900},offline:!live,serviceWorkers:"block"});
    const context=page.context();
    const errors=[];
    page.on("pageerror",e=>errors.push(e.message));
    page.on("console",m=>{if (m.type()==="error") errors.push(m.text());});
    let loading=live;
    await context.route(/^https?:/,route=>{
      const r=route.request();
      if (loading && r.method()==="GET" && r.url().startsWith(new URL(".",url).href)
          && ["document","script","stylesheet"].includes(r.resourceType())) return route.continue();
      errors.push(r.method()+" "+r.url());
      return route.abort();
    });
    await context.routeWebSocket(/.*/,ws=>{
      errors.push("WebSocket "+ws.url());
      return ws.close();
    });
    const response=await page.goto(url);
    if (live) assert.equal(response.status(),200);
    loading=false;
    await context.setOffline(true);
    page.setDefaultTimeout(5000);

    async function fit() {
      assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),
        "Horizontal overflow at "+width+" px");
    }
    async function download(button) {
      const [file]=await Promise.all([page.waitForEvent("download"),page.click(button)]);
      assert.match(file.suggestedFilename(),/\.json$/i);
      return readFileSync(await file.path());
    }
    async function verdict(status,exportable=true) {
      await page.waitForFunction(([s,enabled])=>
        document.querySelector("#status").innerText.trim().startsWith(s) &&
        document.querySelector("#export").disabled===!enabled,[status,exportable]);
      assert.ok(await page.isVisible("#status"));
      await fit();
    }
    const rows=page.locator("#rows tr:visible");
    async function report(status,suite,before,after) {
      await verdict(status);
      const result=JSON.parse(await download("#export"));
      assert.equal(result.schema,"modbus-revisions/1");
      assert.equal(result.status,status);
      assert.deepEqual(result,await compareRuns(suite,before,after));
      const visible=await rows.allInnerTexts();
      assert.equal(visible.length,result.changes.length);
      for (const {id,transition} of result.changes)
        assert.ok(visible.some(row=>row.includes(id) && row.includes(transition)),id+" "+transition);
      return result;
    }
    const load=(key,buffer)=>page.setInputFiles("#"+key+"File",{
      name:key+".json",mimeType:"application/json",buffer
    });
    async function incomplete() {
      assert.ok(await page.isDisabled("#export"));
      assert.equal(await rows.count(),0);
      await fit();
    }

    await verdict("PASS");
    // Retain original bytes, including whitespace, for the suite fingerprint.
    const suite=await download("#saveSuite");
    const before=await download("#saveBefore");
    const after=await download("#saveAfter");
    const sample=await report("PASS",suite,before,after);
    assert.deepEqual(sample.changes,[{id:"cold",transition:"RECOVERED"},{id:"warm",transition:"WITHIN"}]);
    await page.click("#fingerprint summary");
    const hashes=await page.innerText("#hashes");
    for (const digest of [sample.suiteSha256,sample.before.observationsSha256,sample.after.observationsSha256])
      assert.ok(hashes.includes(digest));
    await fit();
    await page.check("#issuesOnly");
    assert.equal(await rows.count(),1);
    assert.match(await rows.innerText(),/RECOVERED/);
    assert.doesNotMatch(await rows.innerText(),/WITHIN/);
    assert.deepEqual(JSON.parse(await download("#export")),sample);
    await page.emulateMedia({media:"print"});
    assert.equal(await rows.count(),2);
    await page.emulateMedia({media:"screen"});
    await page.uncheck("#issuesOnly");
    await page.click("#reverse");
    assert.equal((await report("FAIL",suite,after,before)).counts.REGRESSED,1);

    // Any first upload must discard both remaining example inputs.
    const files={suite,before,after};
    for (const key of Object.keys(files)) {
      await page.click("#example");
      await verdict("PASS");
      await load(key,files[key]);
      await incomplete();
    }
    await load("before",before);
    await incomplete();
    await load("suite",suite);
    assert.deepEqual(await report("PASS",suite,before,after),sample);

    const actual=JSON.parse(after);
    const missing=encode({...actual,readings:actual.readings.slice(1)});
    await load("after",missing);
    assert.equal((await report("HOLD",suite,before,missing)).after.summary.missing,1);
    const extra=encode({...actual,run:"Local <img src=x>",readings:[
      ...actual.readings.toReversed(),{id:"other",unit:"°C",value:1}
    ]});
    await load("after",extra);
    await rows.filter({hasText:"other"}).waitFor();
    assert.equal((await report("HOLD",suite,before,extra)).after.summary.extra,1);
    assert.ok((await page.innerText("body")).includes("Local <img src=x>"));
    assert.equal(await page.locator('img[src="x"]').count(),0);

    for (const invalid of [Buffer.from("{"),before,encode({...actual,suiteSha256:"0".repeat(64)})]) {
      await load("after",invalid);
      await verdict("HOLD",false);
      await incomplete();
      await load("after",after);
      await verdict("PASS");
    }
    await load("suite",Buffer.concat([suite,Buffer.from("\n")]));
    await verdict("HOLD",false);
    await incomplete();
    await page.click("#clear");
    for (const key of Object.keys(files)) assert.equal(await page.inputValue("#"+key+"File"),"");
    await incomplete();
    await page.close();
    assert.deepEqual(errors,[]);
    console.log("PASS revisions browser",live?"live":kit?"kit":"offline",width);
  }
} finally { await browser.close(); }
