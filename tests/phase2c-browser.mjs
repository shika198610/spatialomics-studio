import assert from "node:assert/strict";
import {existsSync,mkdirSync,readFileSync} from "node:fs";
import {parseArgs} from "node:util";

const {values}=parseArgs({options:{url:{type:"string"},shots:{type:"string"},record:{type:"boolean"},encoders:{type:"string"},local:{type:"string"},atacOnly:{type:"boolean"}}});
if (values.encoders) process.env.PLAYWRIGHT_BROWSERS_PATH=values.encoders;
const {chromium}=await import("playwright-core");
const url=values.url??"http://127.0.0.1:5173";
const shots=values.shots??"docs/screenshots/phase2c";
const executablePath=process.env.BROWSER_PATH??["C:/Program Files/Google/Chrome/Application/chrome.exe",
  "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe","/usr/bin/chromium"].find(existsSync);
const viewport={width:1440,height:900};
const browser=await chromium.launch({executablePath});
const page=await browser.newPage({viewport,reducedMotion:values.record?"no-preference":"reduce",
  ...(values.record?{recordVideo:{dir:".qa/video",size:viewport}}:{})});
page.setDefaultTimeout(150_000);
mkdirSync(shots,{recursive:true});
const errors=[];
page.on("pageerror",error=>errors.push(error.message));
page.on("console",entry=>{if(entry.type()==="error") errors.push(entry.text());});
const btn=name=>page.getByRole("button",{name,exact:true});
const combo=name=>page.getByRole("combobox",{name,exact:true});
const canvas=()=>page.locator(".workbench canvas").first();
const complete=()=>page.locator(".calculation-status").getByText("Completed",{exact:true}).waitFor();
const load=id=>JSON.parse(readFileSync(`public/data/${id}.json`,"utf8"));
async function shot(name,fullPage=false) {
  if (values.record) await page.waitForTimeout(750);
  await page.screenshot({path:`${shots}/${name}.png`,fullPage});
}
async function target(data,row=0) {
  const box=await canvas().boundingBox(), [,x,y]=data.spots[row];
  const xs=data.spots.map(spot=>spot[1]), ys=data.spots.map(spot=>spot[2]);
  const x0=Math.min(...xs),x1=Math.max(...xs),y0=Math.min(...ys),y1=Math.max(...ys);
  const k=Math.min(.85*box.width/(x1-x0+data.spacing),.88*box.height/(y1-y0+data.spacing));
  return [box.x+box.width/2+(x-(x0+x1)/2)*k, box.y+box.height/2+(y-(y0+y1)/2)*k];
}

if (values.record) await page.addInitScript(()=>{
  window.addEventListener("DOMContentLoaded",()=>{
    const cursor=document.createElement("span");
    Object.assign(cursor.style,{position:"fixed",left:"0",top:"0",width:"12px",height:"12px",borderRadius:"50%",
      border:"1.5px solid white",background:"#2563eb",boxShadow:"0 0 0 1px #1d4ed8",zIndex:"9999",pointerEvents:"none",opacity:"0"});
    document.body.append(cursor);
    document.addEventListener("pointermove",e=>{
      cursor.style.opacity=".9";
      cursor.style.transform=`translate(${e.clientX-6}px, ${e.clientY-6}px)`;
    });
  });
});

try {
  await page.goto(`${url}/#/datasets`);
  await page.locator("#dataset-brain-atac").waitFor();
  const cardCount=await page.locator(".dataset-card").count();
  assert.ok(cardCount>=(values.atacOnly?4:6));
  const filter=page.getByRole("searchbox",{name:"Search datasets"});
  await filter.fill("P22");
  assert.equal(await page.locator(".dataset-card").count(),values.atacOnly?1:3);
  await filter.clear();
  await combo("Modality").selectOption("ATAC");
  assert.equal(await page.locator("#dataset-brain-atac").count(),1);
  await combo("Species").selectOption("Human");
  await page.getByText("No datasets match these filters.").waitFor();
  await combo("Species").selectOption("");
  await combo("Modality").selectOption("");
  await page.locator("#dataset-brain-atac").scrollIntoViewIfNeeded();
  await page.locator("#dataset-brain-atac img").waitFor();
  await shot("01-datasets",true);
  await page.locator("#dataset-brain-atac").getByRole("link",{name:"Open in workspace"}).click();
  await canvas().waitFor();
  await btn("ATAC").click();
  await page.getByRole("heading",{name:"Spatial peak signal"}).waitFor();
  const data=load("brain-atac");
  assert.equal(data.spots.length,9215);
  await btn("Choose feature").click();
  const feature=Object.keys(data.features.ATAC)[3];
  await page.getByRole("textbox",{name:"Search features"}).fill(feature);
  await btn(feature).click();
  assert.equal(await canvas().getAttribute("data-feature"),feature);
  await page.locator(".route-content").evaluate(el=>Promise.all(el.getAnimations().map(anim=>anim.finished.catch(()=>{}))));
  const point=await target(data);
  await page.mouse.move(...point,{steps:4});
  await page.locator('.tooltip[data-open="true"]').waitFor();
  await page.mouse.click(...point);
  assert.equal(await canvas().getAttribute("data-selected"),data.spots[0][0]);
  assert.equal(await page.locator(".spot-details .property b").last().textContent(),String(data.features.ATAC[feature][0]));
  await page.getByText("Published peak counts (X)",{exact:false}).waitFor();
  await shot("02-atac-explore");
  await combo("Chart view").selectOption("multi");
  assert.equal(await page.locator(".workbench canvas").count(),2);
  await page.getByRole("button",{name:"Zoom in",exact:true}).first().click();
  assert.deepEqual(await page.locator(".workbench canvas").evaluateAll(cs=>cs.map(c=>c.dataset.zoom)),["1.25","1.25"]);

  await btn("Graph Lab").click();
  await complete();
  await combo("Graph type").selectOption("ATAC");
  await complete();
  await page.mouse.click(...await target(data));
  assert.equal(await canvas().getAttribute("data-edges"),"6");
  const k=page.getByRole("spinbutton",{name:"Neighbors (K)"});
  await k.fill("9");
  await k.press("Tab");
  await complete();
  assert.equal(await canvas().getAttribute("data-edges"),"9");
  await shot("03-atac-graph");
  await combo("Graph display").selectOption("difference");
  await complete();
  await page.getByText("Jaccard similarity",{exact:true}).waitFor();
  await shot("04-rna-atac-difference");

  await btn("Clustering").click();
  await complete();
  await combo("Analysis modality").selectOption("ATAC");
  await complete();
  await page.locator(".plot-header").getByText("UMAP",{exact:true}).waitFor();
  await shot("05-atac-clustering");
  await btn("Compare").click();
  await complete();
  assert.deepEqual(await page.locator(".analysis-plot .plot-header b").allTextContents(),["RNA","ATAC","Fusion"]);
  await shot("06-rna-atac-fusion");
  await btn("Aligned Colors").click();
  assert.equal(await combo("Reference result").inputValue(),"Fusion");
  await shot("07-aligned-colors");
  await btn("切换到中文").click();
  await page.getByRole("heading",{name:"结果比较",exact:true}).waitFor();
  await shot("08-atac-cn");
  await btn("Switch to English").click();
  await btn("Task tutorials").click();
  await page.getByRole("link",{name:"Open analysis checklist"}).click();
  await btn("Next").click();
  await btn("Prepare full matrices").click();
  await complete();
  await page.getByText("LSI dimensions",{exact:true}).waitFor();
  await page.getByText("LSI 1 · depth r",{exact:true}).waitFor();
  await shot("08-guided-lsi");
  await btn("Compare").click();

  if (!values.atacOnly) for (const [dataset,mark] of [["brain-h3k27ac","H3K27ac"],["brain-h3k4me3","H3K4me3"]]) {
    await combo("Dataset").selectOption(dataset);
    await complete();
    assert.deepEqual(await page.locator(".analysis-plot .plot-header b").allTextContents(),["RNA",mark,"Fusion"]);
    await shot(`09-${dataset}-compare`);
    await btn("Explore").click();
    await btn(mark).click();
    await page.getByText("Published CUT&Tag peak counts (X)",{exact:false}).waitFor();
    const tissue=load(dataset);
    await page.mouse.click(...await target(tissue));
    assert.equal(await canvas().getAttribute("data-selected"),tissue.spots[0][0]);
    await shot(`10-${dataset}-peaks`);
    await btn("Compare").click();
  }
  if (values.local) {
    await page.goto(`${url}/#/workspace/${values.local}`);
    await canvas().waitFor();
    assert.equal(await combo("Chart view").locator("option").count(),1);
    await btn("Clustering").click();
    await complete();
    await page.getByText("UMAP",{exact:true}).waitFor();
    await shot("11-local-import");
  }
  assert.deepEqual(errors,[]);
  console.log(`PASS: ${cardCount} datasets, filters, measured accessibility, feature search, synchronized views, ATAC Graph Lab, difference, UMAP, comparison, palette, locale${values.local?", local import":""}.`);
} catch (error) {
  await page.screenshot({path:".qa/phase2c-browser-error.png"});
  throw error;
} finally {
  const video=page.video();
  await page.close();
  if (video) await video.saveAs(`${shots}/epigenomics-workspace.webm`);
  await browser.close();
}
