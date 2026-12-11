import assert from "node:assert/strict";
import {existsSync,mkdirSync,readFileSync,writeFileSync} from "node:fs";
import {parseArgs} from "node:util";

const {values}=parseArgs({options:{url:{type:"string"},shots:{type:"string"},record:{type:"boolean"},mode:{type:"string"}}});
if(values.record&&existsSync(".qa/encoders"))process.env.PLAYWRIGHT_BROWSERS_PATH=".qa/encoders";
const {chromium}=await import("playwright-core");
const url=values.url??"http://127.0.0.1:4195";
const out=values.shots??".qa/v051-usability";
const viewport={width:1440,height:900};
mkdirSync(out,{recursive:true});
const browser=await chromium.launch({executablePath:process.env.BROWSER_PATH??[
  "C:/Program Files/Google/Chrome/Application/chrome.exe","/usr/bin/chromium"].find(existsSync)});
const findings={browser:browser.version(),passes:[],measurements:{}};
const spotData=JSON.parse(readFileSync("public/data/hln.json","utf8"));
const xs=spotData.spots.map(row=>row[1]),ys=spotData.spots.map(row=>row[2]);
const minX=Math.min(...xs),maxX=Math.max(...xs),minY=Math.min(...ys),maxY=Math.max(...ys);

async function open(record,media={}) {
  const context=await browser.newContext({viewport,acceptDownloads:true,...media,
    ...(record?{recordVideo:{dir:".qa/video",size:viewport}}:{})});
  if(record) await context.addInitScript(()=>{
    document.addEventListener("DOMContentLoaded",()=>{
      const cursor=document.createElement("i");
      Object.assign(cursor.style,{position:"fixed",left:0,top:0,width:"12px",height:"12px",background:"#2563eb",
        border:"1px solid white",borderRadius:"50%",pointerEvents:"none",zIndex:200,opacity:0});
      document.body.append(cursor);
      document.addEventListener("pointermove",event=>{
        cursor.style.opacity="1";
        cursor.style.transform=`translate(${event.clientX-6}px,${event.clientY-6}px)`;
      });
    });
  });
  const page=await context.newPage();
  page.setDefaultTimeout(60_000);
  const errors=[],posts=[];
  page.on("pageerror",error=>errors.push(error.message));
  page.on("console",message=>{if(message.type()==="error")errors.push(message.text());});
  page.on("request",request=>{
    if(request.method()==="POST"&&request.url().includes("/api/"))posts.push(request.url().split("/").at(-1));
  });
  const yes=page.getByRole("button",{name:"Next",exact:true});
  const coach=page.getByRole("region",{name:"Tutorial progress"});
  return {page,context,errors,posts,coach,yes,
    btn:name=>page.getByRole("button",{name,exact:true}),
    combo:name=>page.getByRole("combobox",{name,exact:true}),
    tool:()=>page.getByRole("group",{name:"Workspace toolbar"}),
    shot:async(name,fullPage=false)=>{
      await page.screenshot({path:`${out}/${name}.png`,fullPage});
      if(record)await page.waitForTimeout(1200);
    },
    ready:()=>page.locator(".calculation-status").getByText("Completed",{exact:true}).waitFor({timeout:140_000}),
    ended:async name=>{
      const video=page.video();
      await context.close();
      if(record&&name)await video?.saveAs(`${out}/${name}.webm`);
    }};
}

async function clickSpot(page,canvas,row=0,factor=1){
  const bounds=await canvas.boundingBox(),[,x,y]=spotData.spots[row];
  const scale=Math.min(.85*bounds.width/(maxX-minX+spotData.spacing),.88*bounds.height/(maxY-minY+spotData.spacing))*factor;
  await page.mouse.click(bounds.x+bounds.width/2+(x-(minX+maxX)/2)*scale,bounds.y+bounds.height/2+(y-(minY+maxY)/2)*scale);
  assert.equal(await canvas.getAttribute("data-selected"),spotData.spots[row][0]);
}
async function download(page,action){
  const [file]=await Promise.all([page.waitForEvent("download"),action()]);
  assert.equal(await file.failure(),null);
  return file;
}
function pass(name){findings.passes.push(name);console.log("PASS",name);}

async function onboarding(){
  const test=await open(values.record);
  const {page,btn,coach,yes,shot}=test;
  try{
    await page.goto(url+"/");
    await page.getByRole("heading",{name:/Explore biology/}).waitFor();
    await page.waitForFunction(()=>document.querySelector("video")?.readyState>=2);
    await shot("v051-home-full",true);
    await page.locator("header nav").getByRole("link",{name:"Datasets"}).click();
    await page.locator(".dataset-card").last().waitFor();
    assert.equal(await page.locator(".dataset-card").count(),6);
    await shot("v051-datasets");
    await page.getByRole("searchbox",{name:"Search datasets"}).fill("_no_such_slice_");
    await btn("Reset filters").waitFor();
    await shot("v051-empty-state");
    await btn("Reset filters").click();
    await page.locator("header nav").getByRole("link",{name:"Workspace"}).click();
    await page.locator(".workbench canvas").waitFor();
    await btn("Quick tour").click();
    await coach.getByText("1 / 7",{exact:true}).waitFor();
    await page.locator(".guide-target").waitFor();
    await shot("v051-onboarding");
    await yes.click();
    await coach.getByText("2 / 7",{exact:true}).waitFor();
    await btn("Back").click();
    await coach.getByText("1 / 7",{exact:true}).waitFor();
    await page.keyboard.press("Escape");
    await coach.waitFor({state:"hidden"});
    await btn("Task tutorials").click();
    const center=page.getByRole("dialog",{name:"Task tutorials"});
    assert.equal(await center.locator(".lesson-list article").count(),9);
    assert.equal(await center.getByRole("button",{name:/Resume/}).count(),1);
    await shot("v051-tutorial-center");
    await center.locator("article").filter({hasText:"Explore spatial expression"}).getByRole("button",{name:"Start",exact:true}).click();
    await coach.getByText("1 / 5",{exact:true}).waitFor();
    await yes.click();
    await coach.getByText("2 / 5",{exact:true}).waitFor();
    assert.equal(await yes.count(),0,"action steps must wait for real operations");
    await btn("Toggle inspector").click();
    await btn("Find the control").click();
    await page.locator(".inspector-frame:not([inert])").waitFor();
    await page.locator('[data-guide="expression-modality"]').getByRole("button",{name:"Protein",exact:true}).click();
    await coach.getByText("3 / 5",{exact:true}).waitFor();
    await btn("Choose feature").click();
    await page.getByRole("textbox",{name:"Search features"}).fill("CD3E");
    await page.locator(".picker-pop").getByRole("button",{name:"CD3E",exact:true}).click();
    await coach.getByText("4 / 5",{exact:true}).waitFor();
    await btn("Zoom in").click();
    await coach.getByText("5 / 5",{exact:true}).waitFor();
    await shot("v051-tutorial-live");
    await clickSpot(page,page.locator(".workbench canvas"),0,1.25);
    await coach.getByText("Complete",{exact:true}).waitFor();
    await shot("v051-tutorial-complete");
    await btn("Done").click();
    await page.reload();
    assert.equal(await btn("Quick tour").count(),0);
    assert.deepEqual(test.errors,[]);
    pass("first visit, anchored tour, exit and resume, tutorial center and full expression tutorial");
  }catch(error){
    await page.screenshot({path:`${out}/onboarding-error.png`}).catch(()=>{});
    throw error;
  }finally{await test.ended("onboarding");}
}

async function workspace(){
  const test=await open(values.record);
  const {page,btn,combo,tool,shot,posts,ready}=test;
  try{
    await page.goto(url+"/#/workspace/hln");
    await page.locator(".workbench canvas").waitFor();
    await btn("Skip tour").click();
    await tool().getByRole("combobox",{name:"Chart view"}).selectOption("multi");
    assert.equal(await page.locator("canvas").count(),2);
    await shot("v051-explore-toolbar");
    await tool().getByRole("combobox",{name:"Chart view"}).selectOption("spatial");
    await btn("Choose feature").click();
    await page.getByRole("textbox",{name:"Search features"}).fill("CD3D");
    await page.locator(".picker-pop").getByRole("button",{name:"CD3D",exact:true}).click();
    await btn("Zoom in").click();
    await clickSpot(page,page.locator("canvas").first(),0,1.25);
    await btn("Graph Lab").click();
    await ready();
    await tool().getByRole("combobox",{name:"Graph display"}).waitFor();
    assert.equal(await page.locator("canvas").first().getAttribute("data-selected"),spotData.spots[0][0]);
    assert.equal(await page.locator("canvas[data-layer=graph]").first().getAttribute("data-edges"),"6");
    await shot("v051-graph-toolbar");
    await page.getByText("How to use",{exact:true}).click();
    await tool().getByText(/outgoing neighborhoods/).waitFor();
    await shot("v051-context-help");
    await page.getByText("How to use",{exact:true}).click();
    await combo("Graph display").selectOption("agreement");
    await ready();
    await page.locator("canvas[data-layer=metric]").waitFor();
    const graphCalls=posts.filter(operation=>operation==="graph").length;
    const histogram=page.getByRole("group",{name:"Jaccard histogram"});
    await histogram.getByRole("button").first().focus();
    await page.keyboard.press("Enter");
    await btn(/Clear histogram highlight/).click();
    await combo("Jaccard mapping").selectOption("fixed");
    await shot("v051-agreement-fixed");
    await combo("Jaccard mapping").selectOption("data");
    await combo("Graph display").selectOption("network");
    await page.locator("[data-network-node]").nth(2).waitFor();
    assert.equal(posts.filter(operation=>operation==="graph").length,graphCalls);
    await shot("v051-network");
    await btn("Explore").click();
    assert.equal(await page.locator("canvas").first().getAttribute("data-feature"),"CD3D");
    assert.equal(await page.locator("canvas").first().getAttribute("data-selected"),spotData.spots[0][0]);
    await page.locator("header nav").getByRole("link",{name:"Methods"}).click();
    await page.getByRole("heading",{name:"Methods & workflow"}).waitFor();
    await page.locator("header nav").getByRole("link",{name:"Workspace"}).click();
    await page.locator(".route-content canvas").first().waitFor();
    assert.equal(await page.locator(".route-content canvas").first().getAttribute("data-feature"),"CD3D");
    assert.equal(await page.locator(".route-content canvas").first().getAttribute("data-zoom"),"1.25");
    await btn("Clustering").click();
    await ready();
    await shot("v051-clustering-toolbar");
    await combo("Chart view").selectOption("box");
    await page.locator(".scientific-chart .plot-header b").filter({hasText:/Box plot/}).waitFor();
    const same=posts.filter(name=>name==="clustering").length;
    await btn("Choose source feature").click();
    await page.getByRole("textbox",{name:"Search source features"}).fill("SAMD11");
    await shot("v051-clustering-picker");
    await page.locator(".source-feature-picker .picker-pop button").filter({hasText:"SAMD11"}).click();
    await page.getByText("SAMD11 · Box plot",{exact:true}).waitFor();
    await combo("Chart view").selectOption("dot");
    await page.locator('.scientific-chart .chart-mark[aria-pressed="true"]').first().waitFor();
    assert.equal(posts.filter(name=>name==="clustering").length,same);
    await shot("v051-feature-linked");
    await btn("Compare").click();
    await ready();
    await btn("Aligned Colors").click();
    await combo("Reference result").selectOption("RNA");
    await page.locator(".legend-match").first().waitFor();
    await combo("Chart view").selectOption("overlap");
    const pair=combo("Result pair");
    assert.equal(await pair.locator("option").count(),3);
    await pair.selectOption("1");
    await page.locator(".chart-description").filter({hasText:/RNA → Fusion/}).waitFor();
    await shot("v051-compare-toolbar");
    await combo("Chart view").selectOption("sankey");
    assert.equal(await combo("Result pair").locator("option").count(),4);
    await page.locator(".scientific-chart .chart-mark").first().focus();
    await page.keyboard.press("Enter");
    await page.getByRole("button",{name:/Clear linked selection/}).waitFor();
    await combo("Chart view").selectOption("difference");
    await page.locator("canvas[data-layer=metric]").waitFor();
    await page.getByText("Export data",{exact:true}).click();
    const csv=await download(page,()=>btn("Labels CSV").click());
    assert.match(csv.suggestedFilename(),/\.csv$/);
    await download(page,()=>btn("Configuration JSON").click());
    await page.getByText("Export data",{exact:true}).click();
    await btn("Analysis history").click();
    await btn("Restore result").first().waitFor();
    await page.waitForFunction(()=>[...document.querySelectorAll(".history-record button")].some(node=>node.textContent==="Restore result"&&!node.disabled));
    await page.getByRole("dialog",{name:"Analysis history"}).getByRole("button",{name:"Close",exact:true}).click();
    await btn("Dark theme").click();
    await btn("切换到中文").click();
    assert.equal(await page.locator("html").getAttribute("data-theme"),"dark");
    await shot("v051-chinese-dark");
    await btn("专注模式").click();
    await page.waitForFunction(()=>document.body.dataset.focus==="workspace");
    await shot("v051-focus");
    await page.keyboard.press("Escape");
    await page.waitForFunction(()=>document.body.dataset.focus!=="workspace");
    assert.deepEqual(test.errors,[]);
    pass("four toolbars, preserved camera/feature/spot, color/histogram without re-compute, pairs, linked selection, exports, theme and focus");
  }catch(error){
    await page.screenshot({path:`${out}/workspace-error.png`}).catch(()=>{});
    throw error;
  }finally{await test.ended("workspace");}
}

async function methods(){
  const test=await open(values.record,{reducedMotion:"reduce"});
  const {page,btn,shot,coach}=test;
  try{
    await page.goto(url+"/#/methods");
    await page.getByRole("heading",{name:"Methods & workflow"}).waitFor();
    const center=()=>page.locator("header nav").evaluate(nav=>{
      const {left,width}=nav.getBoundingClientRect();
      return Math.abs(left+width/2-innerWidth/2);
    });
    for(const [width,height] of [[1920,1080],[1440,900],[1366,768],[1280,720],[390,844]]){
      await page.setViewportSize({width,height});
      const deviation=await center();
      assert.ok(deviation<2,`navigation offset at ${width}: ${deviation}`);
      const excess=await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth);
      assert.ok(excess<2,`layout overflows at ${width}: ${excess}`);
      findings.measurements[`navOffset@${width}`]=deviation;
      if(width===390)await shot("v051-methods-mobile");
    }
    await page.setViewportSize(viewport);
    await page.evaluate(()=>document.fonts.ready);
    const svg=await page.locator(".method-link svg").first().boundingBox();
    assert.ok(svg.width<=16&&svg.height<=16);
    await shot("v051-centered-nav");
    await shot("v051-methods-full",true);
    const knn=page.locator("#knn");
    await knn.getByRole("button",{name:"Center point 1",exact:true}).focus();
    await page.keyboard.press("Enter");
    await knn.getByRole("slider",{name:"Teaching neighbors",exact:true}).fill("5");
    assert.equal(await knn.locator("line").count(),5);
    await shot("v051-method-knn");
    const fusion=page.locator("#fusion");
    await fusion.getByRole("button",{name:"0% A",exact:true}).click();
    assert.match(await fusion.locator("output").innerText(),/A 0\.00 \+ B 1\.00/);
    await fusion.getByRole("button",{name:"50% A",exact:true}).click();
    assert.match(await fusion.locator("output").innerText(),/2\.50/);
    await shot("v051-method-fusion");
    const jaccard=page.locator("#jaccard");
    await jaccard.getByRole("group",{name:"Graph B membership"}).getByRole("button",{name:"1",exact:true}).click();
    assert.match(await jaccard.locator("output").innerText(),/3 \/ 4 = 0\.750/);
    await shot("v051-method-jaccard");
    await page.locator("#representations").getByRole("button",{name:"UMAP",exact:true}).click();
    assert.match(await page.locator("#representations output").innerText(),/P4/);
    await page.locator("#kmeans").getByRole("button",{name:"Step",exact:true}).click();
    assert.match(await page.locator("#kmeans output").innerText(),/Iteration 1/);
    await shot("v051-method-kmeans");
    await page.locator("#matching").getByRole("checkbox",{name:"Align display colors"}).check();
    assert.equal(await page.locator('#matching [data-match="true"]').count(),3);
    await shot("v051-method-matching");
    await btn("Dark theme").click();
    await btn("切换到中文").click();
    await shot("v051-methods-chinese-dark");
    await btn("Switch to English").click();
    await page.locator("#knn .method-link").click();
    await page.waitForURL("**/#/workspace/hln?module=graph&tutorial=neighbors");
    await coach.getByText("1 / 7",{exact:true}).waitFor();
    await page.getByRole("combobox",{name:"Graph display",exact:true}).waitFor();
    assert.deepEqual(test.errors,[]);
    pass("centered navigation in five viewports, six interactive demonstrations, icon geometry and live tutorial link");
  }catch(error){
    await page.screenshot({path:`${out}/methods-error.png`}).catch(()=>{});
    throw error;
  }finally{await test.ended("methods");}
}

async function importer(){
  const test=await open(false);
  const {page,btn,coach,yes}=test;
  const name="Teaching RNA · browser regression "+Date.now();
  let local;
  try{
    await page.goto(url+"/#/datasets?tutorial=import");
    await coach.getByText("1 / 4",{exact:true}).waitFor();
    await btn("Import dataset").click();
    const form=page.getByRole("dialog",{name:"Import dataset"});
    await form.getByRole("link",{name:"Download synthetic teaching RNA H5AD"}).waitFor();
    const sample=await download(page,()=>form.getByRole("link",{name:"Download synthetic teaching RNA H5AD"}).click());
    await coach.getByText("2 / 4",{exact:true}).waitFor();
    await test.shot("v051-import-tutorial");
    await yes.click();
    const samplePath=".qa/teaching-rna-counts.h5ad";
    await sample.saveAs(samplePath);
    await form.locator('input[type="file"]').setInputFiles(samplePath);
    for(const [key,value] of Object.entries({name,species:"Synthetic",tissue:"Teaching only",assay:"Simulated counts"})){
      await form.locator(`input[name=${key}]`).fill(value);
    }
    await form.getByRole("combobox",{name:"Modality",exact:true}).selectOption("rna");
    await form.getByRole("combobox",{name:"Source matrix state",exact:true}).selectOption("count_like_before_total_log");
    await btn("Validate and import").click();
    await page.waitForURL(/#\/workspace\/local-/,{timeout:100_000});
    local=locationId(page.url());
    await page.locator(".workbench canvas").waitFor();
    await coach.getByText("Complete",{exact:true}).waitFor();
    await btn("Done").click();
    await page.goto(url+"/#/datasets/"+local);
    const card=page.locator(".dataset-card").filter({hasText:name});
    page.once("dialog",dialog=>dialog.accept());
    await card.getByRole("button",{name:"Archive local dataset",exact:true}).click();
    await card.waitFor({state:"hidden"});
    assert.deepEqual(test.errors,[]);
    pass("download example, validate through native importer, auto-advance, open and unregister the teaching slice");
  }catch(error){
    await page.screenshot({path:`${out}/import-error.png`}).catch(()=>{});
    throw error;
  }finally{
    if(local){
      const request=test.context.request;
      const options=await request.get(url+"/api/import-options",{headers:{Origin:url}}).catch(()=>null);
      if(options?.ok()){
        const {token}=await options.json();
        const entries=await request.get(url+"/api/local-datasets");
        if(entries.ok()&&Object.hasOwn((await entries.json()).datasets,local))
          await request.delete(url+"/api/local-datasets/"+local,{headers:{Origin:url,"X-Studio-Local-Token":token}});
      }
    }
    await test.ended();
  }
}
const locationId=href=>new URL(href).hash.split("/").at(-1);

async function recovery(){
  const test=await open(false);
  const {page,btn,ready,shot}=test;
  try{
    await page.goto(url+"/#/workspace/hln?module=graph");
    await ready();
    await btn("Skip tour").click();
    const canvas=page.locator("canvas[data-layer=graph]").first();
    await clickSpot(page,canvas);
    await page.route("**/api/health",route=>route.abort("internetdisconnected"));
    await page.getByText("Analysis offline.",{exact:false}).first().waitFor();
    assert.equal(await canvas.getAttribute("data-edges"),"6");
    const k=page.getByRole("spinbutton",{name:"Neighbors (K)",exact:true});
    await k.fill("8");await k.press("Enter");
    assert.equal(await canvas.getAttribute("data-edges"),"6");
    await shot("v051-offline-previous-result");
    await btn("Explore").click();
    await page.locator("canvas[data-layer=expression]").waitFor();
    await btn("Graph Lab").click();
    assert.equal(await canvas.getAttribute("data-edges"),"6");
    await page.unroute("**/api/health");
    await btn("Retry connection").click();
    await ready();
    await page.waitForFunction(()=>document.querySelector("canvas[data-layer=graph]")?.dataset.edges==="8");
    assert.equal(await canvas.getAttribute("data-selected"),spotData.spots[0][0]);
    assert.ok(test.errors.every(error=>error.includes("ERR_INTERNET_DISCONNECTED")));
    pass("connection loss preserves the last graph, Explore stays available, reconnect applies edited K");
  }catch(error){
    await page.screenshot({path:`${out}/recovery-error.png`}).catch(()=>{});
    throw error;
  }finally{await test.ended();}
}

try{
  const scenarios={onboarding,workspace,methods,importer,recovery};
  for(const [name,run] of Object.entries(scenarios))if(!values.mode||values.mode===name)await run();
}finally{
  writeFileSync(out+"/usability-"+(values.mode??"all")+".json",JSON.stringify(findings,null,2)+"\n");
  await browser.close();
}
