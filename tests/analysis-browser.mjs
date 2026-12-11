import assert from "node:assert/strict";
import { existsSync, mkdirSync, readFileSync } from "node:fs";
import { parseArgs } from "node:util";

const { values: args }=parseArgs({options:{
  url:{type:"string"}, offline:{type:"string"}, record:{type:"boolean"}, encoders:{type:"string"},
  "registry-preview":{type:"string"}, shots:{type:"string"},
}});
if (args.encoders) process.env.PLAYWRIGHT_BROWSERS_PATH=args.encoders;
const { chromium }=await import("playwright-core");
const url=args.url || process.env.STUDIO_URL || "http://127.0.0.1:5173";
const offlineUrl=args.offline || process.env.STUDIO_OFFLINE_URL;
const shots=args.shots || "docs/screenshots/phase2b";
const viewport={width:1440,height:900};
const executablePath=process.env.BROWSER_PATH || [
  "C:/Program Files/Google/Chrome/Application/chrome.exe",
  "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
  "/usr/bin/chromium",
].find(existsSync);
const browser=await chromium.launch({executablePath});
const page=await browser.newPage({viewport,reducedMotion:"reduce"});
await page.addInitScript(()=>{
  const markers = new WeakMap();
  const context = CanvasRenderingContext2D.prototype;
  const {setTransform,arc,fill} = context;
  context.setTransform = function(...args) {
    if (this.canvas.dataset.layer === "clusters") markers.set(this.canvas,{colors:new Map()});
    return setTransform.apply(this,args);
  };
  context.arc = function(...args) {
    const frame = markers.get(this.canvas);
    if (frame) frame.radius = args[2];
    return arc.apply(this,args);
  };
  context.fill = function(...args) {
    const frame = markers.get(this.canvas);
    if (frame) frame.colors.set(this.fillStyle,[frame.radius,this.globalAlpha]);
    return fill.apply(this,args);
  };
  window.clusterMarkers = canvas => [...(markers.get(canvas)?.colors ?? [])];
});
page.setDefaultTimeout(150_000);
mkdirSync(shots,{recursive:true});
const errors=[];
page.on("pageerror",e=>errors.push(e.message));
page.on("console",m=>{if(m.type()==="error")errors.push(m.text());});
const btn=(name,p=page)=>p.getByRole("button",{name,exact:true});
const combo=(name,p=page)=>p.getByRole("combobox",{name,exact:true});
const canvases=page.locator(".analysis-plots canvas");
const complete=(p=page)=>p.locator(".calculation-status").getByText(/^(Completed|已完成)$/);
async function shot(name) {
  await page.mouse.move(2,2);
  await page.screenshot({path:shots+"/"+name+".png",animations:"disabled"});
}
async function run(action,p=page) {
  const response=p.waitForResponse(r=>r.url().includes("/api/") && r.request().method()==="POST");
  await action();
  const result=await response;
  assert.equal(result.ok(),true, await result.text());
  await complete(p).waitFor();
  return result.json();
}
async function clickSpot(canvas, dataset, target, client=page) {
  const data=JSON.parse(readFileSync("public/data/"+dataset+".json","utf8"));
  const [id,x,y]=data.spots[target], bounds=await canvas.boundingBox();
  const xs=data.spots.map(p=>p[1]),ys=data.spots.map(p=>p[2]);
  const x0=Math.min(...xs),x1=Math.max(...xs),y0=Math.min(...ys),y1=Math.max(...ys);
  const k=Math.min(.85*bounds.width/(x1-x0+data.spacing),.88*bounds.height/(y1-y0+data.spacing));
  await client.mouse.click(bounds.x+bounds.width/2+(x-(x0+x1)/2)*k,
    bounds.y+bounds.height/2+(y-(y0+y1)/2)*k);
  return id;
}

async function checkPalette(count, expected) {
  const swatches=await page.locator(".cluster-swatches").evaluateAll(legends=>legends.map(legend=>
    Array.from(legend.children,entry=>[entry.textContent,entry.firstElementChild.style.backgroundColor])));
  const numbering=Array.from({length:count},(_,index)=>String(index+1));
  const colors=swatches[0].map(([,color])=>color);
  assert.equal(new Set(colors).size,count);
  if (expected) assert.deepEqual(colors,expected.slice(0,count));
  for (const legend of swatches) {
    assert.deepEqual(legend.map(([label])=>label),numbering);
    assert.deepEqual(legend.map(([,color])=>color),colors);
  }
  const inspector=await page.locator(".cluster-legend").evaluateAll(legends=>legends.map(legend=>
    Array.from(legend.querySelectorAll("button"),button=>[button.firstElementChild.textContent,button.querySelector("i").style.backgroundColor])));
  for (const legend of inspector) {
    assert.deepEqual(legend.map(([label])=>label),numbering.map(id=>"Cluster "+id));
    assert.deepEqual(legend.map(([,color])=>color),colors);
  }
  // Canvas uses hex and CSS serializes the same colors as rgb(). Check the actual draw calls.
  const hex=colors.map(color=>"#"+color.match(/\d+/g).map(channel=>Number(channel).toString(16).padStart(2,"0")).join(""));
  const frames=await canvases.evaluateAll(canvases=>canvases.map(canvas=>window.clusterMarkers(canvas)));
  for (const frame of frames) {
    assert.deepEqual(frame.map(([color])=>color).sort(),[...hex].sort());
    for (const [color,[radius,alpha]] of frame) {
      assert.equal(radius,2.1,`radius of ${color}`);
      assert.ok(Math.abs(alpha-.94)<.005,`opacity of ${color} was ${alpha}`);
    }
  }
  return colors;
}

try {
  await page.goto(url+"/#/workspace/spleen");
  await page.getByRole("heading",{name:"Spatial expression",exact:true}).waitFor();
  // Hold the first real request until the waiting state has been inspected.
  let releaseGraph;
  const graphGate=new Promise(resolve=>{releaseGraph=resolve;});
  await page.route("**/api/graph",async route=>{
    await graphGate;
    await route.continue();
  });
  const initial=run(()=>btn("Graph Lab").click());
  try {
    await page.locator(".calculation-status").getByText("Updating…",{exact:true}).waitFor({timeout:12000});
  } finally {
    releaseGraph();
  }
  await initial;
  await page.unroute("**/api/graph");
  await combo("Graph display").selectOption("global");
  assert.equal(await canvases.first().getAttribute("data-edges"),"2800");
  await shot("01-spatial-graph");
  await combo("Graph display").selectOption("local");
  const id=await clickSpot(canvases.first(),"spleen",0);
  assert.equal(await canvases.first().getAttribute("data-selected"),id);
  assert.equal(await canvases.first().getAttribute("data-edges"),"6");
  await shot("03-neighborhood");
  await run(()=>combo("Graph type").selectOption("RNA"));
  const neighbors=page.getByRole("spinbutton",{name:"Neighbors (K)"});
  const neighborSlider=page.getByRole("slider",{name:"Neighbors (K)"});
  await neighbors.fill("9");
  assert.equal(await neighborSlider.inputValue(),"6");
  await run(()=>neighbors.press("Tab"));
  assert.equal(await neighborSlider.inputValue(),"9");
  assert.equal(await canvases.first().getAttribute("data-edges"),"9");
  await run(()=>neighborSlider.fill("8"));
  assert.equal(await neighbors.inputValue(),"8");
  await neighbors.fill("31");
  await neighbors.press("Enter");
  await page.getByText("Enter 3–30 in steps of 1. The previous value was kept.",{exact:true}).waitFor();
  assert.equal(await neighbors.inputValue(),"8");
  await shot("02-rna-graph");
  await run(()=>page.getByRole("checkbox",{name:"Compare with spatial graph"}).check());
  assert.equal(await canvases.count(),2);
  assert.deepEqual(await canvases.evaluateAll(cs=>cs.map(c=>c.dataset.selected)),[id,id]);
  assert.deepEqual(await canvases.evaluateAll(cs=>cs.map(c=>c.dataset.edges)),["8","8"]);
  await shot("04-graph-comparison");
  await run(()=>combo("Graph type").selectOption("Fusion"));
  await page.locator(".plot-header").getByText("Fusion KNN",{exact:true}).waitFor();
  await combo("Graph display").selectOption("difference");
  await page.locator(".plot-header").getByText("Fusion / RNA",{exact:true}).waitFor();
  assert.equal(await canvases.count(),1);
  await page.getByText("Jaccard similarity",{exact:true}).waitFor();
  const scores=await page.locator(".analysis-summary").first().locator(".property b").allTextContents();
  const [left,both,right]=scores.slice(0,3).map(Number);
  assert.equal(scores.at(-1),(both/(left+both+right)).toFixed(3));
  await shot("04b-neighborhood-difference");

  await run(()=>btn("Clustering").click());
  assert.equal(await canvases.count(),2);
  const clusterColors=await checkPalette(6);
  await shot("05-rna-clusters");
  await run(()=>combo("Analysis modality").selectOption("Protein"));
  await checkPalette(6,clusterColors);
  await shot("06-protein-clusters");
  await run(()=>combo("Analysis modality").selectOption("Fusion"));
  const slider=page.getByRole("slider",{name:"RNA weight",exact:true});
  await run(()=>slider.fill("70"));
  assert.equal(await page.getByRole("spinbutton",{name:"RNA weight"}).inputValue(),"70");
  await shot("07-fusion-weight");
  await checkPalette(6,clusterColors);
  await shot("08-fusion-clusters");
  const same=await clickSpot(canvases.first(),"spleen",1);
  assert.deepEqual(await canvases.evaluateAll(cs=>cs.map(c=>c.dataset.selected)),[same,same]);
  await page.locator(".cluster-legend button").first().click();
  assert.equal(await page.locator(".cluster-legend button").first().getAttribute("aria-pressed"),"true");
  await shot("09-linked-umap");
  await run(()=>combo("Algorithm").selectOption("spectral"));
  await page.getByText("Graph components",{exact:true}).waitFor();
  await run(()=>combo("Algorithm").selectOption("kmeans"));
  const shared=await run(()=>btn("Compare").click());
  assert.equal(await canvases.count(),3);
  await checkPalette(6,clusterColors);
  await page.getByText("All views share a common color palette. Identical colors do not imply corresponding or biologically similar clusters across results.",{exact:true}).waitFor();
  const spot=await clickSpot(canvases.first(),"spleen",0);
  assert.deepEqual(await canvases.evaluateAll(cs=>cs.map(c=>c.dataset.selected)),[spot,spot,spot]);
  await page.getByText("Clustering agreement",{exact:true}).waitFor();
  await shot("10-compare");
  let extraRequests=0;
  const countScientificRequests=r=>{if(r.method()==="POST"&&r.url().includes("/api/")) extraRequests++;};
  page.on("request",countScientificRequests);
  await canvases.first().locator("xpath=../..").getByRole("button",{name:"Zoom in"}).click();
  const zoom=await canvases.first().getAttribute("data-zoom");
  const {x:canvasX,y:canvasY}=await canvases.first().boundingBox();
  await page.mouse.move(canvasX+35,canvasY+35);
  await page.mouse.down();
  await page.mouse.move(canvasX+53,canvasY+48,{steps:3});
  await page.mouse.up();
  const pan=await canvases.first().getAttribute("data-pan");
  assert.notEqual(pan,"0,0");
  await btn("Aligned Colors").click();
  await page.getByText("Colors are aligned by spot overlap with the reference result. This does not imply identical biological identities.",{exact:true}).waitFor();
  assert.equal(await combo("Reference result").inputValue(),"Fusion");
  const legends=page.locator(".cluster-swatches");
  const matchedColors=await legends.first().locator("i").evaluateAll(entries=>entries.map(entry=>entry.style.backgroundColor));
  assert.notDeepEqual(matchedColors,clusterColors);
  assert.deepEqual(await legends.nth(2).locator("i").evaluateAll(entries=>entries.map(entry=>entry.style.backgroundColor)),clusterColors);
  const numbers=shared.results[0].sizes.map((_,index)=>String(index+1));
  assert.deepEqual(await legends.first().locator("button").allTextContents(),numbers);
  assert.deepEqual(await canvases.evaluateAll(cs=>cs.map(c=>[c.dataset.selected,c.dataset.zoom,c.dataset.pan])),
    [[spot,zoom,pan],[spot,zoom,pan],[spot,zoom,pan]]);
  await page.getByText("Spot overlaps · Fusion",{exact:true}).first().click();
  assert.ok(await page.locator(".overlap-scroll td[data-matched]").first().isVisible());
  await shot("10b-compare-aligned");
  await combo("Reference result").selectOption("Protein");
  assert.deepEqual(await legends.nth(1).locator("i").evaluateAll(entries=>entries.map(entry=>entry.style.backgroundColor)),clusterColors);
  await btn("Shared Palette").click();
  await canvases.first().locator("xpath=../..").getByRole("button",{name:"Reset view"}).click();
  await checkPalette(6,clusterColors);
  assert.equal(extraRequests,0);
  page.off("request",countScientificRequests);
  const compareOptions=page.getByRole("group",{name:/Comparison views/});
  await run(()=>compareOptions.getByRole("checkbox",{name:"RNA",exact:true}).uncheck());
  assert.equal(await canvases.count(),2);
  await checkPalette(6,clusterColors);
  await run(()=>compareOptions.getByRole("checkbox",{name:"RNA",exact:true}).check());
  assert.equal(await canvases.count(),3);
  const clusterCount=page.getByRole("spinbutton",{name:"Clusters"});
  await clusterCount.fill("15");
  await run(()=>clusterCount.press("Enter"));
  const fullPalette=await checkPalette(15);
  assert.deepEqual(fullPalette.slice(0,6),clusterColors);
  await shot("13-compare-15-clusters");
  await clusterCount.fill("2");
  await run(()=>clusterCount.press("Enter"));
  await checkPalette(2,fullPalette);
  await clusterCount.fill("6");
  await run(()=>clusterCount.press("Enter"));

  await btn("Task tutorials").click();
  await page.getByRole("link",{name:"Open analysis checklist"}).click();
  await btn("Next").click();
  await run(()=>btn("Prepare full matrices").click());
  await shot("11-guided");
  await btn("Next").click();
  await btn("Skip graph").click();
  assert.equal(await combo("Analysis modality").inputValue(),"Fusion");
  assert.equal(await slider.inputValue(),"70");
  await complete().waitFor();
  await btn("Next").click();
  assert.equal(await canvases.count(),3);
  await btn("切换到中文").click();
  await page.getByRole("heading",{name:"结果比较",exact:true}).waitFor();
  await page.getByText("各视图使用统一色板。相同颜色不代表不同结果中的簇具有对应关系或生物学相似性。",{exact:true}).waitFor();
  await shot("12-workspace-zh");
  await btn("Switch to English").click();

  // An old request may complete after the new slice. Its result must be discarded.
  await btn("Graph Lab").click();
  await complete().waitFor();
  await page.route("**/api/graph",async route=>{
    await new Promise(resolve=>setTimeout(resolve,550));
    await route.continue().catch(()=>{});
  });
  await neighborSlider.fill("12");
  await page.locator(".calculation-status").getByText("Updating…",{exact:true}).waitFor();
  await combo("Dataset").selectOption("thymus");
  await page.waitForURL("**/#/workspace/thymus");
  await canvases.first().waitFor();
  await page.waitForTimeout(800);
  assert.equal(await canvases.first().getAttribute("data-edges"),"0");
  assert.equal(await canvases.first().getAttribute("data-selected"),null);
  await page.unroute("**/api/graph");
  await complete().waitFor();
  await run(()=>combo("Dataset").selectOption("hln"));
  await page.waitForURL("**/#/workspace/hln");
  await btn("Explore").click();
  await page.getByRole("heading",{name:"Spatial expression",exact:true}).waitFor();
  assert.deepEqual(errors,[]);

  if (offlineUrl) {
    const offline=await browser.newPage({viewport,reducedMotion:"reduce"});
    await offline.goto(offlineUrl+"/#/workspace/hln");
    await offline.getByRole("heading",{name:"Spatial expression",exact:true}).waitFor();
    await btn("Graph Lab",offline).click();
    await offline.getByText("Analysis service is not connected",{exact:true}).waitFor();
    assert.equal(await offline.locator(".analysis-plots canvas").getAttribute("data-edges"),"0");
    await btn("Explore",offline).click();
    await btn("Protein",offline).click();
    await offline.getByRole("heading",{name:"Spatial expression",exact:true}).waitFor();
    await offline.close();
    console.log("PASS: live preview with no upstream backend retains expression exploration.");
  }
  if (args["registry-preview"]) {
    const fixture=await browser.newPage({viewport,reducedMotion:"reduce"});
    const manifest=JSON.parse(readFileSync("src/dataset-registry.json","utf8"));
    const facts=JSON.parse(readFileSync("src/dataset-facts.json","utf8"));
    function register(id,modes) {
      const names=Object.fromEntries(modes.map(m=>[m,2]));
      manifest.datasets[id]={...manifest.datasets.hln,name:["Synthetic fixture "+id,"合成测试 "+id],
        browse_file:"data/"+id+".json",modalities:modes.map(m=>({id:m,type:m==="RNA"?"rna":m==="Protein"?"protein":"atac"}))};
      facts[id]={count:9,dimensions:names,coverage:names,bounds:[[0,0],[2,2]]};
      return {schema:1,spacing:1,dimensions:names,
        default:Object.fromEntries(modes.map(m=>[m,"Example 1"])),
        spots:Array.from({length:9},(_,i)=>["synthetic-"+i,i%3,Math.floor(i/3)]),
        features:Object.fromEntries(modes.map((m,j)=>[m,{"Example 1":Array.from({length:9},(_,i)=>j+i),
          "Example 2":Array.from({length:9},(_,i)=>j+2*i)}]))};
    }
    const single=register("one-omics",["Chromatin"]);
    const triple=register("three-omics",["RNA","Protein","Chromatin"]);
    for (const [label,body] of [["dataset-registry",manifest],["dataset-facts",facts]]) {
      await fixture.route(url=>url.pathname==="/src/"+label+".json",
        route=>route.fulfill({contentType:"text/javascript",body:"export default "+JSON.stringify(body)}));
    }
    await fixture.route("**/data/one-omics.json",route=>route.fulfill({json:single}));
    await fixture.route("**/data/three-omics.json",route=>route.fulfill({json:triple}));
    await fixture.goto(args["registry-preview"]+"/#/workspace/one-omics");
    await fixture.locator("canvas").waitFor();
    assert.equal(await fixture.getByRole("combobox",{name:"Chart view",exact:true}).locator("option").count(),1);
    await combo("Dataset",fixture).selectOption("three-omics");
    await btn("Chromatin",fixture).click();
    await btn("Choose feature",fixture).click();
    await btn("Example 2",fixture).click();
    assert.equal(await fixture.locator("canvas").getAttribute("data-feature"),"Example 2");
    await btn("Graph Lab",fixture).click();
    assert.ok((await combo("Graph type",fixture).locator("option").allTextContents()).includes("Chromatin"));
    await btn("Compare",fixture).click();
    const groups=fixture.getByRole("group",{name:/Comparison views/});
    await groups.getByRole("checkbox",{name:"RNA",exact:true}).uncheck();
    await groups.getByRole("checkbox",{name:"Chromatin",exact:true}).check();
    assert.equal(await groups.getByRole("checkbox",{name:"Chromatin",exact:true}).isChecked(),true);
    assert.equal(await fixture.getByRole("slider",{name:"Chromatin weight"}).count(),1);
    await fixture.close();
    console.log("PASS: synthetic browser registry exposes one/three modalities, dynamic features, graph types, weights and view choices.");
  }
  console.log("PASS: real graph, K, neighbor clicks, graph comparison, Fusion graph, cluster and UMAP selection, weights, three-way comparison, guided flow, locale, dataset switches, stale requests.");
  if (args.record || process.env.STUDIO_RECORD==="1") {
    const demo=await browser.newPage({viewport,recordVideo:{dir:".qa/video",size:viewport}});
    const hold=()=>demo.waitForTimeout(1350);
    const video=demo.video();
    await demo.goto(url+"/#/workspace/hln");
    await combo("Dataset",demo).selectOption("spleen");
    await hold();
    await run(()=>btn("Graph Lab",demo).click(),demo);
    await hold();
    const numeric=demo.getByRole("spinbutton",{name:"Neighbors (K)"});
    await numeric.fill("9");
    await run(()=>numeric.press("Tab"),demo);
    await clickSpot(demo.locator(".analysis-plots canvas").first(),"spleen",0,demo);
    await hold();
    await run(()=>combo("Graph type",demo).selectOption("RNA"),demo);
    await run(()=>demo.getByRole("checkbox",{name:"Compare with spatial graph"}).check(),demo);
    await hold();
    await run(()=>btn("Clustering",demo).click(),demo);
    await hold();
    await run(()=>combo("Analysis modality",demo).selectOption("Fusion"),demo);
    await run(()=>demo.getByRole("slider",{name:"RNA weight"}).fill("70"),demo);
    await hold();
    await run(()=>btn("Compare",demo).click(),demo);
    await demo.waitForTimeout(2300);
    await demo.close();
    await video.saveAs(shots+"/analytical-workspace.webm");
    console.log("Recorded analytical-workspace.webm.");
  }
} finally {
  await browser.close();
}

