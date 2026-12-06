import assert from "node:assert/strict";
import {createReadStream,existsSync,mkdirSync,statSync} from "node:fs";
import http from "node:http";
import {parseArgs} from "node:util";

const {values}=parseArgs({options:{url:{type:"string"},shots:{type:"string"},encoders:{type:"string"},part:{type:"string"}}});
if(values.encoders) process.env.PLAYWRIGHT_BROWSERS_PATH=values.encoders;
const {chromium}=await import("playwright-core");
const executablePath=process.env.BROWSER_PATH??["C:/Program Files/Google/Chrome/Application/chrome.exe",
  "/usr/bin/chromium"].find(existsSync);
const browser=await chromium.launch({executablePath});
const url=values.url??"http://127.0.0.1:5173";
const shots=values.shots??".qa/phase2c1";
const viewport={width:1440,height:900};
const media=values.encoders?{recordVideo:{dir:".qa/video",size:viewport}}:{};
mkdirSync(shots,{recursive:true});
const errors=[];

async function open(record=false){
  const page=await browser.newPage({viewport,...(record?media:{})});
  page.setDefaultTimeout(120_000);
  page.on("pageerror",error=>errors.push(error.message));
  if(record) await page.addInitScript(()=>{
    document.addEventListener("DOMContentLoaded",()=>{
      const cursor=document.createElement("span");
      Object.assign(cursor.style,{position:"fixed",width:"12px",height:"12px",borderRadius:"50%",
        left:"0",top:"0",border:"1px solid white",background:"#2563eb",boxShadow:"0 0 0 1px #1d4ed8",zIndex:"9",pointerEvents:"none",opacity:"0"});
      document.body.append(cursor);
      document.addEventListener("pointermove",event=>{
        cursor.style.opacity="1";
        cursor.style.transform=`translate(${event.clientX-6}px,${event.clientY-6}px)`;
      });
    });
  });
  return page;
}
const screenshot=(page,name,fullPage=false)=>page.screenshot({path:`${shots}/${name}.png`,fullPage});
const hold=(page,ms)=>page.video()?page.waitForTimeout(ms):Promise.resolve();
async function close(page,name) {
  const video=page.video();
  await page.close();
  if(video) await video.saveAs(`${shots}/${name}.webm`);
}

try {
  if(!values.part||values.part==="catalog"){
    const page=await open(true);
    const calls=[];
    page.on("request",request=>calls.push(request.url()));
    await page.goto(url+"/#/datasets");
    const cards=page.locator(".dataset-card");
    assert.equal(await cards.count(),6);
    for (const image of await page.locator(".catalog-preview img").all()){
      await image.scrollIntoViewIfNeeded();
      await image.evaluate(img=>img.decode());
      assert.deepEqual(await image.evaluate(img=>[img.naturalWidth,img.naturalHeight,img.loading]),[640,360,"lazy"]);
    }
    assert.ok(!calls.some(path=>/\/data\/[^/]+\.json$/.test(path)));
    await page.evaluate(()=>window.scrollTo(0,0));
    await screenshot(page,"01-datasets",true);
    await hold(page,1400);
    const card=cards.first(), image=card.locator("img"), action=card.locator(".catalog-preview-action");
    const motion=()=>card.evaluate(el=>getComputedStyle(el).transform);
    const target=await card.boundingBox();
    await page.mouse.move(target.x+30,target.y+60,{steps:30});
    await page.waitForTimeout(350);
    assert.equal(await motion(),"matrix(1, 0, 0, 1, 0, -4)");
    assert.equal(await image.evaluate(el=>getComputedStyle(el).transform),"matrix(1.05, 0, 0, 1.05, 0, 0)");
    assert.equal(await action.evaluate(el=>getComputedStyle(el).opacity),"1");
    await screenshot(page,"02-dataset-hover");
    await hold(page,2300);
    await page.mouse.move(26,225,{steps:22});
    await page.waitForTimeout(450);
    assert.equal(await motion(),"none");
    assert.equal(await action.evaluate(el=>getComputedStyle(el).opacity),"0");
    await hold(page,850);
    if(page.video()){
      await cards.nth(1).hover();
      await hold(page,1300);
      await page.mouse.move(34,225,{steps:20});
      await hold(page,750);
    }
    await card.locator("a").first().focus();
    await page.keyboard.press("Enter");
    await page.waitForURL("**/#/workspace/hln");
    await page.locator(".workbench canvas").waitFor();
    await page.getByRole("button",{name:"切换到中文"}).click();
    await page.getByRole("heading",{name:"空间表达"}).waitFor();
    const cdp=await page.context().newCDPSession(page);
    await cdp.send("DOM.enable");
    await cdp.send("CSS.enable");
    const {root}=await cdp.send("DOM.getDocument");
    await page.evaluate(()=>document.fonts.ready);
    for (const selector of [".canvas-title h1",".workbench .kicker"]){
      const {nodeId}=await cdp.send("DOM.querySelector",{nodeId:root.nodeId,selector});
      const {fonts}=await cdp.send("CSS.getPlatformFontsForNode",{nodeId});
      assert.ok(fonts.some(font=>font.isCustomFont&&/Noto Sans SC/.test(font.familyName)), JSON.stringify(fonts));
      assert.equal(await page.locator(selector).first().evaluate(el=>getComputedStyle(el).letterSpacing),"normal");
    }
    assert.ok(calls.some(path=>/noto-sans-sc.*\.woff2/.test(path)));
    assert.ok(calls.some(path=>/inter.*\.woff2/.test(path)));
    await screenshot(page,"03-chinese-workspace");
    await hold(page,1300);
    await page.getByRole("button",{name:"Switch to English"}).click();
    await page.goto(url+"/#/datasets");
    await page.emulateMedia({reducedMotion:"reduce"});
    await card.hover();
    assert.equal(await motion(),"none");
    assert.equal(await image.evaluate(el=>getComputedStyle(el).transform),"none");
    await close(page,"dataset-card-hover");
    const touch=await browser.newPage({viewport:{width:390,height:844},hasTouch:true,isMobile:true});
    await touch.goto(url+"/#/datasets");
    await touch.locator("#dataset-hln").getByRole("link",{name:"Open in workspace"}).tap();
    await touch.waitForURL("**/#/workspace/hln");
    await touch.close();
    console.log("PASS six lazy measured PNGs, no expression download in the catalog, hover/restore, keyboard, touch, reduced motion, locally rendered Chinese fonts.");
  }

  if(!values.part||values.part==="import"){
    const page=await open(true);
    await page.goto(url+"/#/datasets");
    const btn=name=>page.getByRole("button",{name,exact:true});
    await btn("Import dataset").click();
    await page.locator(".file-drop input:enabled").waitFor({state:"attached"});
    await hold(page,950);
    await page.locator(".file-drop input").setInputFiles({name:"invalid.h5ad",mimeType:"application/octet-stream",buffer:Buffer.from("invalid")});
    const dialog=page.getByRole("dialog");
    async function fill(name){
      for(const [label,value] of [["Dataset name",name],["Species","Human"],["Tissue","Lymph node"],["Assay technology","Published protein panel"]])
        await dialog.getByLabel(label,{exact:true}).fill(value);
      await dialog.getByLabel("Modality",{exact:true}).selectOption("protein");
      await dialog.getByLabel("Source matrix state",{exact:true}).selectOption("published_adt_unknown_normalization");
    }
    await fill("Invalid H5AD smoke test");
    await btn("Validate and import").click();
    await dialog.getByRole("alert").getByText(/H5AD structure/).waitFor();
    await hold(page,1700);
    await btn("Remove file invalid.h5ad").click();
    await page.locator(".file-drop input").setInputFiles("data/raw/adata_ADT.h5ad");
    const name="Human Lymph Node · local protein";
    await fill(name);
    await hold(page,1300);
    await dialog.getByText("Coordinate and position fields").click();
    await dialog.getByLabel("Axis order").selectOption("yx");
    await screenshot(page,"06-import-form");
    await hold(page,2300);
    await btn("Validate and import").click();
    await page.waitForURL(/#\/workspace\/local-[0-9a-f]{20}$/);
    const id=page.url().split("/").at(-1);
    await page.locator(".workbench canvas").waitFor();
    await screenshot(page,"07-import-workspace");
    await hold(page,2100);
    await page.goto(url+"/#/datasets");
    const local=page.locator("#dataset-"+id);
    await local.scrollIntoViewIfNeeded();
    await local.locator("img").evaluate(img=>img.decode());
    await local.getByText("Dataset details").click();
    await local.getByText("Registered locally").waitFor();
    await hold(page,1200);
    await screenshot(page,"08-import-catalog");
    console.log("PASS uploaded public source H5AD through Chrome, rejected malformed H5AD, generated local preview and workspace.",id);
    await close(page,"browser-import");
    const retire=await open();
    await retire.goto(url+"/#/datasets");
    const archived=retire.locator("#dataset-"+id);
    retire.once("dialog",confirmation=>confirmation.accept());
    await archived.getByRole("button",{name:"Archive local dataset"}).click();
    await archived.waitFor({state:"detached"});
    await retire.close();
  }

  if(!values.part||values.part==="progress"){
    const page=await open();
    // Deliver the original JSON unchanged, with slower transport to sample the
    // browser's real byte progress independently of localhost and CDP versions.
    const file="public/data/brain-atac.json";
    const base=new URL(url);
    const server=http.createServer((request,response)=>{
      if(request.url!=="/data/brain-atac.json"){
        const proxy=http.request(new URL(request.url,base),{method:request.method,headers:{...request.headers,host:base.host}},upstream=>{
          response.writeHead(upstream.statusCode,upstream.headers);
          upstream.pipe(response);
        });
        proxy.on("error",()=>response.destroy());
        request.pipe(proxy);
        return;
      }
      response.writeHead(200,{"content-length":statSync(file).size,"content-type":"application/json"});
      const stream=createReadStream(file,{highWaterMark:128*1024});
      stream.on("data",chunk=>{
        stream.pause();
        response.write(chunk);
        setTimeout(()=>stream.resume(),180);
      });
      stream.on("end",()=>response.end());
      response.on("close",()=>stream.destroy());
    });
    await new Promise(resolve=>server.listen(0,"127.0.0.1",resolve));
    try {
    await page.goto(`http://127.0.0.1:${server.address().port}/#/workspace/brain-atac`);
    await page.waitForFunction(()=>{
      const bar=document.querySelector(".slice-progress [role=progressbar]");
      return bar&&Number(bar.getAttribute("aria-valuenow"))>10&&Number(bar.getAttribute("aria-valuenow"))<95;
    },{},{timeout:40_000});
    await screenshot(page,"04-first-load");
    await page.locator(".workbench canvas").waitFor();
    const states=[];
    page.on("response",async response=>{
      if(response.url().includes("/api/tasks/")&&response.status()===200) states.push(await response.json().catch(()=>null));
    });
    const complete=()=>page.locator(".calculation-status").getByText("Completed",{exact:true}).waitFor();
    await page.getByRole("button",{name:"Clustering",exact:true}).click();
    await complete();
    await page.getByText("Advanced parameters",{exact:true}).click();
    const number=page.getByRole("spinbutton",{name:"Clusters"});
    const seed=page.getByRole("spinbutton",{name:"Random seed"});
    const initial=Number(await number.inputValue());
    const expected=initial+4;
    await number.fill(String(expected));
    const updatedSeed=Date.now()%2147483647;
    await seed.fill(String(updatedSeed));
    await seed.press("Tab");
    await page.locator(".config-trace").getByText(/Showing/).waitFor();
    await page.locator(".config-trace").getByText(new RegExp(`Requested.*${expected} clusters.*seed ${updatedSeed}`)).waitFor();
    assert.match(await page.locator(".config-trace").innerText(),new RegExp(`Showing.*${initial} clusters`));
    assert.ok(await page.locator(".analysis-plot canvas").count()>0);
    await page.waitForFunction(()=>document.querySelector(".analysis-progress .task-label span")?.textContent?.match(/Fitting|Preparing|Waiting/),{},{timeout:30_000});
    await screenshot(page,"05-calculation-update");
    await complete();
    assert.ok(states.some(state=>state?.status==="running"||state?.status==="queued"),JSON.stringify(states));
    console.log("PASS real slice byte progression and elapsed time, real tracked analysis phase, displayed and requested parameters, old canvas retained.");
    } finally {
      await page.close();
      server.close();
    }
  }
  assert.deepEqual(errors,[]);
} finally {
  await browser.close();
}
