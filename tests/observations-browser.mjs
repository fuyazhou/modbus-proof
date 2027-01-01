import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {readFileSync} from "node:fs";
import {createRequire} from "node:module";
import {resolve} from "node:path";
import {fileURLToPath,pathToFileURL} from "node:url";

const args=process.argv.slice(2);
const live=args.length===1 && args[0]==="--live";
const kit=args.length===2 && args[0]==="--kit" && args[1];
if (args.length && !live && !kit)
  throw Error("Usage: node tests/observations-browser.mjs [--live | --kit DIRECTORY]");
const url=live ? "https://fuyazhou.github.io/modbus-proof/observations.html" :
  kit ? pathToFileURL(resolve(kit,"proof/observations.html")).href :
  new URL("../docs/observations.html",import.meta.url).href;
const fixture=fileURLToPath(new URL("../docs/telegraf.json",import.meta.url));
const bytes=readFileSync(fixture);
const {cases}=JSON.parse(bytes);
const sha256=createHash("sha256").update(bytes).digest("hex");
const jsonFile=(name,data)=>({name,mimeType:"application/json",buffer:Buffer.from(JSON.stringify(data))});
const {chromium}=createRequire(import.meta.url)("playwright");
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH});
try {
  for (const width of [1280,360]) {
    const page=await browser.newPage({viewport:{width,height:900},offline:!live,serviceWorkers:"block"});
    const context=page.context();
    const errors=[];
    page.on("pageerror",e=>errors.push(e.message));
    page.on("console",m=>{if(m.type()==="error") errors.push(m.text());});
    // Permit static site assets only during the initial live navigation.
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
      return JSON.parse(readFileSync(await file.path(),"utf8"));
    }
    async function verdict(status) {
      await page.waitForFunction(s=>document.querySelector("#status").innerText.trim().startsWith(s),status);
      assert.ok(await page.isVisible("#status"));
      assert.ok(await page.isHidden("#error"));
      assert.ok(await page.isEnabled("#saveResults"));
      await fit();
    }
    async function result(status) {
      await verdict(status);
      const report=await download("#saveResults");
      assert.equal(report.schema,"modbus-comparison/1");
      assert.equal(report.status,status);
      assert.equal(report.summary.total,5);
      return report;
    }
    const load=data=>page.setInputFiles("#actualFile",jsonFile("observations.json",data));
    async function scope(...plans) {
      const links=page.locator("#help a:visible");
      const urls=await links.evaluateAll(items=>items.map(a=>a.href));
      assert.deepEqual(urls,kit?[]:plans.map(plan=>"https://fuyazhou.github.io/engineering-desk/?plan="+plan));
    }
    async function clear() {
      await page.click("#clear");
      await scope();
      for (const input of ["#baselineFile","#actualFile"]) assert.equal(await page.inputValue(input),"");
      for (const button of ["#saveTemplate","#saveActual","#saveResults","#actualFile"])
        assert.ok(await page.isDisabled(button));
      assert.ok(await page.isHidden("#results"));
      assert.ok(await page.isHidden("#fingerprint"));
      assert.ok(await page.isHidden("#error"));
    }

    await verdict("FAIL");
    await scope("custom");
    assert.equal(await page.locator("#rows tr[data-issue]").count(),1);
    await page.click("#loadRecorded");
    const recorded=await result("PASS");
    assert.equal(recorded.summary.passed,5);
    assert.match(recorded.scope,/positive readings only/i);
    const readings=await download("#saveActual");
    assert.equal(readings.suiteSha256,sha256);
    assert.equal(readings.run,recorded.run);
    assert.equal(createHash("sha256").update(JSON.stringify(readings,null,2)+"\n").digest("hex"),recorded.observationsSha256);
    assert.deepEqual(readings.readings,cases.map(({id,unit,expected})=>({id,unit,value:expected})));
    await page.check("#issuesOnly");
    assert.ok(await page.isVisible("#empty"));
    await page.uncheck("#issuesOnly");
    await page.click("#loadExample");
    const demo=await result("FAIL");
    assert.notEqual(recorded.observationsSha256,demo.observationsSha256);
    assert.equal(demo.rows.find(r=>r.status==="FAIL").actual,-12345.6);
    assert.equal(demo.summary.passed,4);
    assert.equal(demo.summary.failed,1);
    await page.check("#issuesOnly");
    assert.equal(await page.locator("#rows tr:visible").count(),1);
    assert.match(await page.innerText("#rows"),/FAIL/);
    await page.click("#fingerprint summary");
    assert.equal(await page.innerText("#sha"),sha256);
    await fit();
    await clear();

    await page.setInputFiles("#baselineFile",fixture);
    const template=await download("#saveTemplate");
    assert.deepEqual(template,{schema:"modbus-observations/1",suiteSha256:sha256,run:"Run A",
      readings:cases.map(({id,unit})=>({id,unit,value:null}))});
    await load(template);
    assert.equal((await result("HOLD")).summary.missing,5);

    const actual=structuredClone(template);
    actual.run="Local mock <img src=x>";
    actual.readings.forEach((r,i)=>{r.value=readings.readings[i].value;});
    actual.readings.reverse();
    await load(actual);
    const complete=await result("PASS");
    assert.equal(await page.innerText("#runLabel"),actual.run);
    assert.equal(await page.locator("#runLabel img").count(),0);
    assert.equal(complete.run,actual.run);
    assert.equal(complete.suiteSha256,sha256);
    assert.equal(complete.summary.passed,5);
    assert.deepEqual(complete.rows.map(r=>[r.id,r.actual,r.actualUnit]),cases.map(c=>[c.id,c.expected,c.unit]));

    const wrong=structuredClone(actual);
    wrong.readings[0].unit="kW";
    await load(wrong);
    const failed=await result("FAIL");
    assert.equal(failed.summary.failed,1);
    assert.match(failed.rows.find(r=>r.status==="FAIL").reason,/unit mismatch/i);
    await load({...actual,readings:actual.readings.slice(1)});
    assert.equal((await result("HOLD")).summary.missing,1);

    await load({...actual,suiteSha256:"0".repeat(64)});
    await page.waitForSelector("#error");
    assert.match(await page.innerText("#error"),/fingerprint mismatch/i);
    await scope();
    assert.ok(await page.isDisabled("#saveResults"));
    await fit();
    await load(actual);
    await verdict("PASS");
    await scope("custom");

    // Changing only a trailing newline must invalidate the previous comparison.
    await page.setInputFiles("#baselineFile",{name:"new.json",mimeType:"application/json",
      buffer:Buffer.concat([bytes,Buffer.from("\n")])});
    const changed=await download("#saveTemplate");
    assert.notEqual(changed.suiteSha256,sha256);
    assert.ok(await page.isDisabled("#saveResults"));
    assert.ok(await page.isHidden("#results"));
    const rtu={...cases[0],id:"legacy",count:2,request:"01 04 00 00 00 02 71 CB",
      reply:"01 04 04 43 66 80 00 6F DF"};
    delete rtu.transport;
    const suite={version:1,name:"Private name",cases:[rtu,{...rtu,id:"explicit",transport:"rtu"}]};
    await page.setInputFiles("#baselineFile",jsonFile("rtu.json",suite));
    await page.waitForSelector("#saveTemplate:enabled");
    await scope("suite","custom");
    const manuals=createRequire(import.meta.url)("../docs/manuals.js");
    await page.setInputFiles("#baselineFile",jsonFile("manuals.json",manuals));
    await page.waitForSelector("#saveTemplate:enabled");
    await scope("custom");
    const over={...suite,cases:Array.from({length:11},(_,i)=>({...rtu,id:"point"+i,unit:"label"+i}))};
    await page.setInputFiles("#baselineFile",jsonFile("large.json",over));
    await page.waitForSelector("#saveTemplate:enabled");
    await scope("custom");
    suite.cases.push(cases[0]);
    await page.setInputFiles("#baselineFile",jsonFile("mixed.json",suite));
    await page.waitForSelector("#saveTemplate:enabled");
    await scope("custom");
    const bad=JSON.parse(bytes);
    bad.cases[0].expected=1;
    await page.setInputFiles("#baselineFile",jsonFile("bad.json",bad));
    await page.waitForSelector("#error");
    assert.match(await page.innerText("#error"),/Baseline failed at p001/);
    await scope();
    for (const id of ["#actualFile","#saveTemplate","#saveResults"]) assert.ok(await page.isDisabled(id));
    await clear();
    await fit();
    await page.close();
    assert.deepEqual(errors,[]);
    console.log("PASS observations browser",live?"live":kit?"kit":"offline",width);
  }
} finally { await browser.close(); }
