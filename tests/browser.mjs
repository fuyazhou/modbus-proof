import {createRequire} from "node:module";
import {readFileSync, mkdirSync, existsSync} from "node:fs";
import {spawnSync} from "node:child_process";
import assert from "node:assert/strict";
const {chromium}=createRequire(import.meta.url)("playwright");
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH});
mkdirSync("qa-local",{recursive:true});
try {
  for (const width of [1440,390,320]) {
    const page=await browser.newPage({viewport:{width,height:900}});
    const errors=[];
    page.on("pageerror",e=>errors.push(e.message));
    page.on("console",m=>{if(m.type()==="error") errors.push(m.text());});
    page.on("request",r=>{if(!r.url().startsWith("file:")) errors.push(r.url());});
    await page.goto(new URL("../docs/index.html",import.meta.url).href);
    const score=()=>page.textContent("#score");
    assert.match(await score(),/2 passed.*1 failed/);
    await page.screenshot({path:"qa-local/"+width+".png",fullPage:true});
    const fit=async()=>assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    await fit();
    await page.selectOption("#order","CDAB");
    assert(await page.isDisabled("#print"));
    await page.click("#run");
    assert.match(await score(),/3 passed.*0 failed/);
    await page.fill("#scale","");
    await page.click("#run");
    assert(await page.isVisible("#error"));
    assert(await page.isDisabled("#report"));
    await page.fill("#scale","1");
    await page.click("#run");
    await page.click("#copy");
    await page.click("#run");
    assert.match(await score(),/4 passed/);
    page.once("dialog",d=>d.accept());
    await page.click("#remove");
    await page.click("#run");
    for (const id of ["save","report"]) {
      const pending=page.waitForEvent("download");
      await page.click("#"+id);
      await (await pending).saveAs("qa-local/"+id+".json");
    }
    const cli=spawnSync(process.execPath,["cli.mjs","qa-local/save.json","--json"],{encoding:"utf8"});
    assert.equal(cli.status,0);
    assert.deepEqual(JSON.parse(cli.stdout),JSON.parse(readFileSync("qa-local/report.json")));
    await page.click("#import");
    await page.fill("#json",'{"name":1,"name":2}');
    await page.click("#load");
    assert.match(await page.innerText("#bad"),/Duplicate/);
    const suite=JSON.parse(readFileSync("qa-local/save.json"));
    suite.cases[0].name='<img src=x onerror=alert(1)>';
    await page.fill("#json",JSON.stringify(suite));
    await page.click("#load");
    assert.equal(await page.locator("img").count(),0);
    assert.match(await page.innerText("#cases"),/img/);
    await page.fill("#invalid","00004248");
    await page.click("#run");
    assert.match(await page.innerText("#finding"),/Reserved wire/);
    await fit();
    await page.emulateMedia({media:"print"});
    assert.match(await page.innerText("#paper"),/Reserved wire value/);
    await page.pdf({path:"qa-local/report.pdf",format:"A4"});
    await page.emulateMedia({media:"screen"});
    if (existsSync("qa-local/examples.json")) {
      const count=JSON.parse(readFileSync("qa-local/examples.json")).cases.length;
      await page.click("#import");
      await page.setInputFiles("#file","qa-local/examples.json");
      await page.waitForFunction(()=>document.getElementById("json").value.length>10);
      await page.click("#load");
      assert.match(await score(),new RegExp(count+" passed.*0 failed"));
      await fit();
    }
    if (width===1440) {
      // A suite near the byte limit must remain importable after a save.
      const c=suite.cases[1];
      suite.cases=Array.from({length:1000},(_,i)=>({...c,id:"v"+i,
        request:c.request.padEnd(1960),reply:c.reply.padEnd(1960)}));
      const buffer=Buffer.from(JSON.stringify(suite));
      assert(buffer.length<4*1024*1024 && JSON.stringify(suite,null,2).length>4*1024*1024);
      await page.click("#import");
      await page.setInputFiles("#file",{name:"large.json",mimeType:"application/json",buffer});
      await page.waitForFunction(()=>document.getElementById("json").value.length>10);
      await page.click("#load");
      assert.match(await score(),/1000 passed/);
      const pending=page.waitForEvent("download");
      await page.click("#save");
      const path=await (await pending).path();
      assert.deepEqual(JSON.parse(readFileSync(path)),suite);
      assert.equal(spawnSync(process.execPath,["cli.mjs",path]).status,0);
    }
    assert.deepEqual(errors,[]);
    console.log("PASS browser",width);
    await page.close();
  }
} finally { await browser.close(); }
