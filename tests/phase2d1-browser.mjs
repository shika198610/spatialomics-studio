import assert from "node:assert/strict";
import {existsSync,mkdirSync,readFileSync,writeFileSync} from "node:fs";
import {parseArgs} from "node:util";

const {values:options}=parseArgs({options:{
  url:{type:"string"},shots:{type:"string"},only:{type:"string"},dataset:{type:"string"},record:{type:"boolean"},
}});
if(options.record && existsSync(".qa/encoders")) process.env.PLAYWRIGHT_BROWSERS_PATH=".qa/encoders";
const {chromium}=await import("playwright-core");
const url=options.url??"http://127.0.0.1:4195";
const shots=options.shots??".qa/phase2d1";
const viewport={width:1440,height:900};
const artifacts=".qa/phase2d1-exports";
const cases=[["hln","Protein"],["spleen","Protein"],["thymus","Protein"],["brain-atac","ATAC"],
  ["brain-h3k27ac","H3K27ac"],["brain-h3k4me3","H3K4me3"]];
mkdirSync(shots,{recursive:true});
mkdirSync(artifacts,{recursive:true});
const results=[];
const browser=await chromium.launch({executablePath:process.env.BROWSER_PATH??[
  "C:/Program Files/Google/Chrome/Application/chrome.exe","/usr/bin/chromium"].find(existsSync)});

async function visit(dataset,module,record=false) {
  const context=await browser.newContext({viewport,acceptDownloads:true,
    ...(record?{recordVideo:{dir:".qa/video",size:viewport}}:{})});
  const page=await context.newPage();
  const errors=[], requests=[];
  page.setDefaultTimeout(30_000);
  page.on("pageerror",error=>errors.push(error.message));
  page.on("console",message=>{if(message.type()==="error") errors.push(message.text());});
  page.on("request",request=>{
    if(request.method()==="POST"&&request.url().includes("/api/")){
      requests.push({operation:request.url().split("/").at(-1),body:request.postDataJSON()});
    }
  });
  if(record) await page.addInitScript(()=>{
    document.addEventListener("DOMContentLoaded",()=>{
      const cursor=document.createElement("i");
      Object.assign(cursor.style,{position:"fixed",width:"12px",height:"12px",borderRadius:"50%",background:"#2563eb",
        border:"1px solid white",pointerEvents:"none",zIndex:"9999",opacity:"0",top:"0",left:"0"});
      document.body.append(cursor);
      document.addEventListener("pointermove",event=>{
        cursor.style.opacity="1";
        cursor.style.transform=`translate(${event.clientX-6}px,${event.clientY-6}px)`;
      });
    });
  });
  const button=name=>page.getByRole("button",{name,exact:true});
  const combo=name=>page.getByRole("combobox",{name,exact:true});
  const complete=()=>page.locator(".calculation-status").getByText("Completed",{exact:true}).waitFor({timeout:150_000});
  const count=operation=>requests.filter(request=>request.operation===operation).length;
  const shot=async name=>{
    await page.mouse.move(152,130);
    await page.waitForTimeout(record?650:350);
    await page.screenshot({path:`${shots}/${name}.png`});
  };
  const download=async (action,name)=>{
    const [file]=await Promise.all([page.waitForEvent("download"),action()]);
    const path=`${artifacts}/${name}`;
    await file.saveAs(path);
    return readFileSync(path,"utf8");
  };
  await page.goto(`${url}/#/workspace/${dataset}?module=${module}`);
  await complete();
  await page.locator(".route-content").evaluate(node=>Promise.all(node.getAnimations().map(animation=>animation.finished.catch(()=>{}))));
  return {page,context,errors,requests,button,combo,complete,count,shot,download};
}

function source(dataset){
  return JSON.parse(readFileSync(`public/data/${dataset}.json`,"utf8"));
}

async function point(canvas,data,index) {
  const bounds=await canvas.boundingBox(),[,x,y]=data.spots[index];
  const xs=data.spots.map(row=>row[1]), ys=data.spots.map(row=>row[2]);
  const x0=Math.min(...xs),x1=Math.max(...xs),y0=Math.min(...ys),y1=Math.max(...ys);
  const scale=Math.min(.85*bounds.width/(x1-x0+data.spacing),.88*bounds.height/(y1-y0+data.spacing));
  return [bounds.x+bounds.width/2+(x-(x0+x1)/2)*scale,bounds.y+bounds.height/2+(y-(y0+y1)/2)*scale];
}

function overlap(a,b) {
  const union=new Set([...a,...b]);
  return {size:union.size,value:a.filter(item=>b.includes(item)).length/union.size};
}

async function endpoint(context,path,body){
  const response=await context.request.post(url+"/api/"+path,{data:body,timeout:150_000});
  assert.ok(response.ok(),`${path} ${response.status()} ${JSON.stringify(body).slice(0,75)}`);
  return response.json();
}

async function graphCase(dataset,assay){
  const first=dataset==="hln", record=first&&options.record;
  const test=await visit(dataset,"graph",record);
  const {page,context,errors,button,combo,complete,shot,download}=test;
  const canvas=page.locator("canvas[data-layer=graph]").first();
  const data=source(dataset);
  const mode=combo("Graph display");
  const root=0, barcode=data.spots[root][0];
  async function canvasState(layer,edges,id){
    await page.waitForFunction(({layer,edges,id})=>{
      const node=document.querySelector(`canvas[data-layer=${layer}]`);
      return node?.dataset.edges===String(edges)&&(node?.dataset.selected??null)===id;
    },{layer,edges,id});
  }
  async function setK(k){
    const field=page.getByRole("spinbutton",{name:"Neighbors (K)",exact:true});
    await field.fill(String(k));
    await field.press("Tab");
    await page.locator(".analysis-plot .plot-header").getByText(new RegExp("K = "+k+"$")).first().waitFor({timeout:150_000});
    await complete();
  }
  async function exportSvg(open,name){
    await open.click();
    const svg=await download(()=>button("Download figure").click(),name);
    await button("Close").click();
    assert.match(svg,/<svg[^>]* xmlns=/);
    return svg;
  }
  try {
    const xy=await point(canvas,data,root);
    await page.mouse.move(...xy,{steps:6});
    await page.locator(".tooltip[data-open=true] b").waitFor();
    assert.equal(await page.locator(".tooltip[data-open=true] b").textContent(),barcode);
    await page.mouse.click(...xy);
    await canvasState("graph",6,barcode);
    if(first){
      await shot("after-spatial");
      await page.mouse.move(...xy,{steps:5});
      await page.mouse.wheel(0,-610);
      await shot("after-spatial-detail");
      await button("Reset view").click();
    }
    await mode.selectOption("global");
    await canvasState("graph",6,barcode);
    const bounds=await canvas.boundingBox();
    await page.mouse.click(bounds.x+9,bounds.y+9);
    await canvasState("graph",2800,null);
    await mode.selectOption("local");
    await canvasState("graph",0,null);
    await page.mouse.click(...await point(canvas,data,root));
    await setK(9);
    await canvasState("graph",9,barcode);
    if(first)await shot("after-spatial-k9");
    await combo("Graph type").selectOption(assay);
    await page.locator(".analysis-plot .plot-header b").filter({hasNotText:"Spatial"}).first().waitFor({timeout:150_000});
    await complete();
    await canvasState("graph",9,barcode);
    await combo("Graph type").selectOption("Spatial");
    await mode.selectOption("difference");
    await combo("Graph B").selectOption(assay);
    await complete();
    const [a,b]=await Promise.all(["Spatial",assay].map(modality=>endpoint(context,"graph",{dataset,k:9,modality})));
    const ids=data.spots.map(spot=>spot[0]);
    for(const graph of [a,b]){
      assert.deepEqual(graph.positions,ids);
      assert.ok(graph.neighbors.every((row,index)=>row.length===9&&new Set(row).size===9&&!row.includes(index)));
    }
    const selected=overlap(a.neighbors[root],b.neighbors[root]);
    await canvasState("graph",selected.size,barcode);
    await page.getByText("Jaccard similarity",{exact:true}).waitFor();
    if(first)await shot("after-difference");
    const priorRequests=test.count("graph");
    await button("Open Agreement Map").click();
    await canvasState("metric",selected.size,barcode);
    const raw=page.locator(".agreement-current strong");
    assert.equal(await raw.textContent(),selected.value.toFixed(3));
    const metric=page.locator("canvas[data-layer=metric]");
    const beforeZoom=await metric.boundingBox();
    await button("Zoom in").click();
    await canvasState("metric",selected.size,barcode);
    if(first)await button("Reset view").click();
    assert.ok(beforeZoom.width>0);
    const toggle=page.getByRole("checkbox",{name:"Show local edges"});
    await toggle.uncheck();
    await canvasState("metric",0,barcode);
    assert.equal(await raw.textContent(),selected.value.toFixed(3));
    await toggle.check();
    await canvasState("metric",selected.size,barcode);
    const range=combo("Jaccard mapping");
    await range.selectOption("fixed");
    await page.getByText("Fixed Jaccard (0–1)",{exact:true}).waitFor();
    await range.selectOption("manual");
    await page.getByRole("spinbutton",{name:"Display minimum"}).fill("0.1");
    await page.getByRole("spinbutton",{name:"Display maximum"}).fill("0.7");
    await button("Apply range").click();
    assert.match(await page.locator(".agreement-footer .legend").innerText(),/0\.1[\s\S]*0\.7/);
    await range.selectOption("quantile");
    await page.getByText("Within-pair percentile · ties share color",{exact:true}).waitFor();
    assert.equal(await raw.textContent(),selected.value.toFixed(3));
    const agreement=a.neighbors.map((row,i)=>overlap(row,b.neighbors[i]).value);
    const sorted=[...agreement].sort((x,y)=>x-y);
    const quantile=q=>sorted[Math.round((sorted.length-1)*q)];
    if(first){
      await combo("Agreement palette").selectOption("Cividis");
      await shot("after-agreement-quantile");
      const svg=await exportSvg(page.locator(".analysis-plot .export-button").first(),"hln-agreement.svg");
      assert.match(svg,/Within-pair percentile/);
      assert.match(svg,/<line /);
      const csv=await download(()=>button("Export agreement CSV").click(),"hln-agreement.csv");
      const lines=csv.trim().split(/\r?\n/);
      assert.equal(lines.length,ids.length+1);
      for(const [i,line] of lines.slice(1).entries()){
        const fields=line.split(",");
        assert.equal(fields[1].replaceAll('"',""),ids[i]);
        assert.equal(Number(fields.at(-1).replaceAll('"',"")),agreement[i]);
      }
      await combo("Agreement palette").selectOption("Viridis");
    }
    await range.selectOption("data");
    await page.getByText("Jaccard · current graph pair range",{exact:true}).waitFor();
    if(first){
      await shot("after-agreement");
      await page.locator(".analysis-inspector").evaluate(node=>{node.scrollTop=0;});
      await shot("after-agreement-controls");
    }
    await button("Open Network View").click();
    await canvasState("graph",selected.size,barcode);
    const network=page.locator(".scientific-chart");
    const nodes=network.locator("[data-network-node]");
    async function verifyNetwork(root,second=false){
      const first=new Set([root,...a.neighbors[root],...b.neighbors[root]]);
      const candidates=new Set(first);
      if(second)for(const node of first)for(const next of [...a.neighbors[node],...b.neighbors[node]])candidates.add(next);
      await page.waitForFunction(total=>document.querySelectorAll("[data-network-node]").length===total,Math.min(80,candidates.size));
      const drawn=await nodes.evaluateAll(items=>items.map(node=>Number(node.dataset.networkNode)));
      assert.ok([...first].every(node=>drawn.includes(node)));
      assert.ok(drawn.every(node=>candidates.has(node)));
      const expected=[];
      const index=new Set(drawn);
      for(const from of drawn){
        for(const to of new Set([...a.neighbors[from],...b.neighbors[from]])){
          if(!index.has(to))continue;
          const left=a.neighbors[from].includes(to),right=b.neighbors[from].includes(to);
          expected.push(`${from}:${to}:${left&&right?"shared":left?"a":"b"}`);
        }
      }
      const edges=await network.locator("[data-edge-from]").evaluateAll(items=>items.map(node=>
        `${node.dataset.edgeFrom}:${node.dataset.edgeTo}:${node.dataset.edgeTone}`));
      assert.deepEqual(edges.sort(),expected.sort());
      if(candidates.size>80)await network.getByText(/omitted \(limit 80\)/).waitFor();
      return [drawn.length,edges.length,candidates.size-drawn.length];
    }
    const one=await verifyNetwork(root);
    const layout=combo("Network layout");
    const before=await nodes.nth(1).locator("circle").getAttribute("cx");
    await layout.selectOption("radial");
    assert.notEqual(await nodes.nth(1).locator("circle").getAttribute("cx"),before);
    await layout.selectOption("force");
    const target=nodes.nth(1).getByRole("button");
    await nodes.nth(1).locator("circle").hover();
    const targetId=await target.getAttribute("aria-label");
    await network.getByText(new RegExp(targetId+" · Subgraph degree")).waitFor();
    assert.equal(test.count("graph"),priorRequests,"display-only interactions should not request another graph");
    if(first)await shot("after-network");
    await page.getByRole("checkbox",{name:"Second hop"}).check();
    const two=await verifyNetwork(root,true);
    if(first){
      await shot("after-network-second-hop");
      await button("Dark theme").click();
      assert.equal(await page.locator("html").getAttribute("data-theme"),"dark");
      await shot("after-dark");
      const svg=await exportSvg(network.locator(".export-button"),"hln-network.svg");
      assert.match(svg,/data-edge-from=/);
      assert.match(svg,/<marker /);
    }
    const next=Number(await nodes.nth(1).getAttribute("data-network-node"));
    await nodes.nth(1).getByRole("button").focus();
    await page.keyboard.press("Enter");
    await canvasState("graph",overlap(a.neighbors[next],b.neighbors[next]).size,ids[next]);
    await verifyNetwork(next,true);
    if(first)await shot("after-network-linked");
    await button("Open Difference View").click();
    await canvasState("graph",overlap(a.neighbors[next],b.neighbors[next]).size,ids[next]);
    assert.deepEqual(errors,[]);
    results.push({dataset,assay,count:ids.length,k:9,mean:agreement.reduce((sum,x)=>sum+x,0)/ids.length,
      min:quantile(0),p10:quantile(.1),median:quantile(.5),p90:quantile(.9),max:quantile(1),
      zeros:agreement.filter(value=>value===0).length,oneHop:one,twoHop:two});
    console.log("PASS Graph",dataset,JSON.stringify(results.at(-1)));
  } catch(error){
    await page.screenshot({path:`.qa/graph-error-${dataset}.png`}).catch(()=>{});
    throw error;
  } finally {
    const video=page.video();
    await context.close();
    if(record) await video?.saveAs(".qa/phase2d1-graph-original.webm");
  }
}

async function featuresCase(){
  const {page,context,errors,button,combo,complete,count,shot}=await visit("hln","clustering");
  const input=page.getByRole("textbox",{name:"Search source features",exact:true});
  const panel=page.locator(".feature-inspector");
  const selector=button("Choose source feature");
  const view=combo("Chart view");
  const title=page.locator(".scientific-chart .plot-header b");
  const hln=source("hln");
  async function plotTitle(value){
    await title.and(page.getByText(value,{exact:true})).waitFor({timeout:150_000});
    assert.ok(await page.locator(".scientific-chart [role=button]").count()>0);
  }
  try {
    const ranked=await endpoint(context,"clustering",{dataset:"hln",modality:"RNA"});
    const summary=await endpoint(context,"features",{dataset:"hln",modality:"RNA",cluster:0,
      labels:ranked.labels,groups:ranked.sizes.length,position_ids:ranked.positions});
    const top=summary.features[0];
    const clusterRequests=count("clustering");
    await view.selectOption("box");
    await plotTitle(top.name+" · Box plot");
    assert.equal((await selector.innerText()).trim(),top.name);
    await shot("clustering-default-box");
    const all=await endpoint(context,"feature-search",{dataset:"hln",modality:"RNA"});
    assert.equal(all.total,summary.source_features);
    const candidate=all.features.find(item=>!(item.name in hln.features.RNA)&&item.id!==item.name);
    assert.ok(candidate,"the search must reach a feature outside the browser subset with a distinct ID");
    await selector.click();
    await input.fill(candidate.id.toLowerCase());
    const match=panel.locator(".picker-pop button").filter({hasText:candidate.name}).first();
    await match.waitFor();
    assert.ok((await match.innerText()).includes(candidate.id));
    await shot("clustering-source-search");
    const response=page.waitForResponse(res=>res.url().endsWith("/api/feature")&&res.request().postDataJSON().column===candidate.column);
    await input.press("Enter");
    assert.equal((await (await response).json()).id,candidate.id);
    await plotTitle(candidate.name+" · Box plot");
    await view.selectOption("violin");
    await plotTitle(candidate.name+" · Violin plot");
    const selected=page.locator(".scientific-chart .chart-mark[aria-pressed=true]");
    await view.selectOption("heatmap");
    assert.ok((await selected.first().getAttribute("aria-label")).startsWith(candidate.name+" ·"));
    await view.selectOption("dot");
    assert.ok((await selected.first().getAttribute("aria-label")).startsWith(candidate.name+" ·"));
    await view.selectOption("ranking");
    await page.locator(".feature-ranking").getByRole("button",{name:candidate.name,pressed:true,exact:true}).waitFor();
    await view.selectOption("violin");
    await selector.click();
    await input.fill(top.name.toLowerCase());
    await panel.locator(".picker-pop button").filter({hasText:top.name}).first().click();
    await plotTitle(top.name+" · Violin plot");
    await view.selectOption("heatmap");
    assert.ok((await selected.first().getAttribute("aria-label")).startsWith(top.name+" ·"));
    const newMark=page.locator(".scientific-chart .chart-mark[aria-pressed=false]").first();
    const newName=(await newMark.getAttribute("aria-label")).split(" · ")[0];
    await newMark.focus();
    await page.keyboard.press("Enter");
    assert.equal((await selector.innerText()).trim(),newName);
    await view.selectOption("dot");
    assert.ok((await selected.first().getAttribute("aria-label")).startsWith(newName+" ·"));
    await view.selectOption("ranking");
    await page.locator(".feature-ranking").getByRole("button",{name:newName,pressed:true,exact:true}).waitFor();
    await view.selectOption("box");
    await plotTitle(newName+" · Box plot");
    await combo("Feature modality").selectOption("Protein");
    await page.locator(".scientific-chart .plot-header b").filter({hasNotText:newName}).waitFor();
    assert.notEqual((await selector.innerText()).trim(),newName);
    await button("切换到中文").click();
    const lines=await page.locator(".feature-inspector .feature-field").evaluateAll(labels=>labels.map(label=>{
      const range=document.createRange();
      range.selectNode(label.firstChild);
      return range.getClientRects().length;
    }));
    assert.deepEqual(lines,[1,1,1]);
    await shot("clustering-chinese-inspector");
    assert.equal(clusterRequests,count("clustering"));
    await button("Switch to English").click();
    await page.goto(url+"/#/workspace/brain-atac?module=clustering");
    await complete();
    await view.selectOption("box");
    await combo("Feature modality").selectOption("ATAC");
    await page.locator(".scientific-chart .plot-header b").filter({hasText:"chr"}).waitFor({timeout:150_000});
    const brain=source("brain-atac");
    const atacCatalog=await endpoint(context,"feature-search",{dataset:"brain-atac",modality:"ATAC"});
    assert.equal(atacCatalog.total,brain.dimensions.ATAC);
    const atacLastPage=await endpoint(context,"feature-search",{dataset:"brain-atac",modality:"ATAC",offset:atacCatalog.total-10});
    const peak=atacLastPage.features.find(item=>!(item.name in brain.features.ATAC));
    assert.ok(peak);
    await selector.click();
    await input.fill(peak.id);
    await panel.locator(".picker-pop button").filter({hasText:peak.name}).first().click();
    await plotTitle(peak.name+" · Box plot");
    await shot("clustering-full-atac-feature");
    assert.deepEqual(errors,[]);
    console.log("PASS Clustering full-source picker, default, chart synchronization, modality/dataset change and Chinese labels");
  } catch(error){
    await page.screenshot({path:".qa/clustering-picker-error.png"}).catch(()=>{});
    throw error;
  } finally {await context.close();}
}

try {
  if(options.only!=="features"){
    for(const [dataset,assay] of cases.filter(([id])=>!options.dataset||options.dataset===id))await graphCase(dataset,assay);
    assert.ok(results.length,"Choose an available dataset");
    if(!options.dataset)writeFileSync(`${shots}/graph-metrics.json`,JSON.stringify({chrome:browser.version(),results},null,2)+"\n");
  }
  if(options.only!=="graph")await featuresCase();
} finally {await browser.close();}
