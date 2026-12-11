import assert from "node:assert/strict";
import {existsSync,mkdirSync,readFileSync,writeFileSync} from "node:fs";
import {parseArgs} from "node:util";
const {values}=parseArgs({options:{url:{type:"string"},shots:{type:"string"},exports:{type:"string"},encoders:{type:"string"},record:{type:"boolean"},metrics:{type:"string"}}});
if(values.encoders)process.env.PLAYWRIGHT_BROWSERS_PATH=values.encoders;
const {chromium}=await import("playwright-core");
const url=values.url??"http://127.0.0.1:5173";
const shots=values.shots??".qa/phase2d",exports=values.exports??".qa/phase2d-exports";
const viewport={width:1440,height:900};
const browser=await chromium.launch({executablePath:process.env.BROWSER_PATH??[
  "C:/Program Files/Google/Chrome/Application/chrome.exe","/usr/bin/chromium"].find(existsSync)});
const page=await browser.newPage({viewport,reducedMotion:"reduce",acceptDownloads:true,
  ...(values.record?{recordVideo:{dir:".qa/video",size:viewport}}:{})});
page.setDefaultTimeout(95000);
mkdirSync(shots,{recursive:true});mkdirSync(exports,{recursive:true});
const requestCounts={};
const errors=[];
page.on("pageerror",error=>errors.push(error.message));
page.on("console",entry=>{if(entry.type()==="error")errors.push(entry.text());});
page.on("request",request=>{
  if(request.method()==="POST"&&request.url().includes("/api/")){
    const key=request.url().split("/").at(-1);
    requestCounts[key]=(requestCounts[key]??0)+1;
  }
});
if(values.record) await page.addInitScript(()=>{
  window.addEventListener("DOMContentLoaded",()=>{
    const cursor=document.createElement("i");
    Object.assign(cursor.style,{position:"fixed",width:"11px",height:"11px",borderRadius:"50%",background:"#2563eb",
      border:"1px solid white",pointerEvents:"none",zIndex:"9999",left:"0",top:"0",opacity:"0"});
    document.body.append(cursor);
    document.addEventListener("pointermove",event=>{cursor.style.opacity="1";cursor.style.transform=`translate(${event.clientX-5}px,${event.clientY-5}px)`;});
  });
});
const btn=name=>page.getByRole("button",{name,exact:true});
const select=name=>page.getByRole("combobox",{name,exact:true});
const canvas=()=>page.locator(".workbench canvas").first();
const complete=()=>page.locator(".calculation-status").getByText("Completed",{exact:true}).waitFor();
const shot=(name,fullPage=false)=>page.screenshot({path:`${shots}/${name}.png`,fullPage});
const pause=(time=450)=>values.record?page.waitForTimeout(time):Promise.resolve();
async function save(action,name){
  const [download]=await Promise.all([page.waitForEvent("download"),action()]);
  await download.saveAs(`${exports}/${name}`);
  return readFileSync(`${exports}/${name}`);
}
async function draw(canvas,points){
  const box=await canvas.boundingBox();
  await page.mouse.move(box.x+box.width*points[0][0],box.y+box.height*points[0][1]);await page.mouse.down();
  for(const [x,y] of points.slice(1))await page.mouse.move(box.x+box.width*x,box.y+box.height*y,{steps:8});
  await page.mouse.up();
}
const holdArea=[
  [.36,.29],[.56,.22],[.68,.42],[.54,.56],[.40,.52],[.36,.29],
];
try{
  await page.goto(url);
  await page.locator(".product-demo").waitFor();
  await page.evaluate(()=>document.fonts.ready);
  await shot("01-home");
  await shot("02-home-full",true);
  await page.getByRole("link",{name:"Datasets",exact:true}).click();
  assert.equal(await page.locator(".dataset-card img").count(),6);
  await shot("03-datasets",true);

  await page.goto(url+"/#/workspace/hln");
  await canvas().waitFor();
  await btn("切换到中文").click();
  await shot("04-chinese-workspace");
  await btn("Switch to English").click();
  await btn("Dark theme").click();
  assert.equal(await page.locator("html").getAttribute("data-theme"),"dark");
  await shot("05-dark-workspace");
  await btn("System theme").click();
  await btn("Light theme").click();
  await btn("Focus mode").click();
  await shot("06-focus");
  await page.keyboard.press("Escape");
  await btn("Zoom in").click();
  await btn("Rectangle ROI").click();
  const selectionStarted=performance.now();
  await draw(canvas(),[[.27,.22],[.61,.65]]);
  const roiMs=performance.now()-selectionStarted;
  const rectangle=Number(await canvas().getAttribute("data-roi-count"));
  assert.ok(rectangle>0&&rectangle<3484);
  await shot("11-rectangle-roi");await pause();
  await btn("Lasso ROI").click();
  await draw(canvas(),holdArea);
  const roi=Number(await canvas().getAttribute("data-roi-count"));
  assert.ok(roi>0&&roi<3484&&roi!==rectangle);
  await shot("12-lasso-roi");await pause();
  await page.getByText("Regions of interest",{exact:false}).click();
  await page.getByRole("textbox",{name:"ROI name"}).fill("Measured center");
  await btn("Save ROI").click();
  await btn("Clear ROI").click();
  assert.equal(Number(await canvas().getAttribute("data-roi-count")),0);
  await btn("Restore ROI").click();
  assert.equal(Number(await canvas().getAttribute("data-roi-count")),roi);
  const roiCsv=await save(()=>btn("CSV").click(),"hln-roi.csv");
  assert.equal(roiCsv.toString().trim().split("\r\n").length,roi+1);
  await btn("Select spot").click();

  await btn("Clustering").click();
  await page.locator(".analysis-progress").waitFor({timeout:1800}).then(()=>shot("22-actual-calculate")).catch(()=>{});
  await complete();
  assert.deepEqual(await page.locator(".analysis-plots canvas").evaluateAll(nodes=>nodes.map(node=>Number(node.dataset.roiCount))),[roi,roi]);
  await shot("13-roi-linked-umap");
  const originalClusterRequests=requestCounts.clustering;
  await page.locator(".analysis-plots .cluster-swatches button").first().click();
  await page.getByText(/eligible source features/).waitFor();
  await page.locator(".feature-inspector").scrollIntoViewIfNeeded();
  const featureCsv=await save(()=>btn("Export feature statistics").click(),"hln-feature-ranking.csv");
  assert.match(featureCsv.toString(),/detected_share_inside,detected_share_outside/);
  assert.ok(featureCsv.toString().trim().split("\r\n").length>1);
  await shot("07-cluster-inspector");await pause();
  const heatStart=performance.now();
  await select("Chart view").selectOption("heatmap");
  const heat=page.locator(".scientific-chart .chart-mark").first();
  await heat.waitFor();
  const heatMs=performance.now()-heatStart;
  await shot("08-feature-heatmap");
  const resultTime=performance.now();
  await heat.click();
  await page.locator(".plot-header").getByText("Published X",{exact:true}).waitFor();
  const columnMs=performance.now()-resultTime;
  assert.ok((requestCounts.feature??0)>=1);
  assert.equal(requestCounts.clustering,originalClusterRequests);
  await select("Chart view").selectOption("dot");
  await page.getByText(/Feature dot plot/).first().waitFor();
  await shot("09-feature-dot-plot");
  await select("Chart view").selectOption("violin");
  await page.getByText(/Violin plot/).first().waitFor();
  await shot("10-violin");
  await select("Chart view").selectOption("box");
  await page.getByText(/Box plot/).first().waitFor();
  await page.getByText("Export data",{exact:true}).click();
  await btn("Labels CSV").click();
  const configs=await save(()=>btn("Configuration JSON").click(),"hln-clustering.json");
  await page.getByText("Export data",{exact:true}).click();
  assert.equal(JSON.parse(configs).configuration.clusters,6);
  await page.locator(".scientific-chart").getByRole("button",{name:"Export figure"}).click();
  const popup=page.getByRole("dialog",{name:"Export figure"});
  await popup.locator("img").waitFor();
  await shot("20-publication-export");
  const svg=await save(()=>btn("Download figure").click(),"hln-feature-box.svg");
  assert.match(svg.toString(),/<rect/);assert.doesNotMatch(svg.toString(),/<image/);
  await popup.getByLabel("Format").selectOption("png");
  const pngStart=performance.now();
  const png=await save(()=>btn("Download figure").click(),"hln-feature-box.png");
  const pngMs=performance.now()-pngStart;
  assert.deepEqual([png.readUInt32BE(16),png.readUInt32BE(20)],[1600,1050]);
  assert.ok(png.includes("pHYs"));
  await popup.getByLabel("Format").selectOption("pdf");
  const pdf=await save(()=>btn("Download figure").click(),"hln-feature-box.pdf");
  assert.ok(pdf.toString("ascii",0,8).startsWith("%PDF-1.4"));
  await btn("Close").click();

  await btn("Analysis history").click();
  await btn("Restore result").first().waitFor();
  await shot("19-analysis-history");
  const historyStart=performance.now();
  await btn("Restore result").first().click();
  await complete();
  const historyMs=performance.now()-historyStart;
  assert.equal(requestCounts.clustering,originalClusterRequests);
  await btn("Analysis history").click();
  await btn("Add to Compare").first().click();
  await page.getByRole("heading",{name:"Compare",exact:true}).waitFor();
  await complete();
  const sankeyStart=performance.now();
  await select("Chart view").selectOption("sankey");
  await page.locator(".scientific-chart .chart-mark").filter({has:page.locator("path")}).first().focus();
  const sankeyMs=performance.now()-sankeyStart;
  await page.keyboard.press("Enter");
  assert.ok(Number(await canvas().getAttribute("data-emphasized-count"))>0);
  await shot("16-sankey");await pause();
  await select("Chart view").selectOption("overlap");
  await select("Overlap normalization").selectOption("row");
  await page.locator(".scientific-chart .chart-mark").first().focus();
  await page.keyboard.press("Enter");
  await shot("17-overlap");
  await select("Chart view").selectOption("difference");
  assert.equal(await canvas().getAttribute("data-layer"),"metric");
  await shot("18-spatial-difference");
  await page.getByText("Export data",{exact:true}).click();
  const comparisonCsv=await save(()=>btn("Labels CSV").click(),"hln-comparison-labels.csv");
  await page.getByText("Export data",{exact:true}).click();
  assert.equal(comparisonCsv.toString().trim().split("\r\n").length,3485);

  await btn("Graph Lab").click();
  await complete();
  await select("Graph display").selectOption("agreement");
  await complete();
  const graphRequests=requestCounts.graph;
  assert.equal(await canvas().getAttribute("data-layer"),"metric");
  await shot("14-neighborhood-agreement");
  const agreement=await save(()=>btn("Export agreement CSV").click(),"hln-neighborhood-agreement.csv");
  assert.equal(agreement.toString().trim().split("\r\n").length,3485);
  await select("Graph display").selectOption("network");
  await page.getByText(/Directed edges come from the selected graphs/, {exact:false}).filter({visible:true}).last().waitFor();
  await page.locator(".scientific-chart .chart-mark").last().click();
  await shot("15-network-view");await pause();
  await page.getByText("Display settings").click();
  await select("Color scale").selectOption("Cividis");
  assert.equal(await select("Color scale").inputValue(),"Cividis");
  assert.equal(requestCounts.clustering,originalClusterRequests);
  await page.getByRole("link",{name:"Methods",exact:true}).click();
  await page.getByRole("spinbutton",{name:"Teaching neighbors"}).fill("5");
  await page.getByRole("spinbutton",{name:"Teaching neighbors"}).press("Enter");
  await page.locator("#method-demos").scrollIntoViewIfNeeded();
  await shot("21-methods");
  for(const [width,height] of [[1920,1080],[1366,768],[390,844]]){
    await page.setViewportSize({width,height});
    for(const path of ["/","/datasets","/methods","/workspace/hln"]){
      await page.goto(url+"/#"+path);
      assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2),`${width} overflow on ${path}`);
    }
  }
  assert.deepEqual(errors,[]);
  const measurements={browser:browser.version(),roi,rectangle,roiPointerSequence_ms:Math.round(roiMs),sourceClickToPlot_ms:Math.round(columnMs),
    heatmapSwitch_ms:Math.round(heatMs),sankeySwitch_ms:Math.round(sankeyMs),pngExport_ms:Math.round(pngMs),
    historyRestore_ms:Math.round(historyMs),graphRequests,requestCounts};
  if(values.metrics)writeFileSync(values.metrics,JSON.stringify(measurements,null,2));
  console.log(JSON.stringify(measurements));
}catch(error){
  await shot("error");
  throw error;
}finally{
  const video=page.video();
  await page.close();
  if(video)await video.saveAs(`${shots}/advanced-workflow.webm`);
  await browser.close();
}
