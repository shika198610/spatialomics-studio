import assert from "node:assert/strict";
import { existsSync, mkdirSync, readFileSync } from "node:fs";
import { parseArgs } from "node:util";

const {values}=parseArgs({options:{url:{type:"string"},shots:{type:"string"},record:{type:"boolean"},encoders:{type:"string"}}});
if (values.encoders) process.env.PLAYWRIGHT_BROWSERS_PATH=values.encoders;
const {chromium}=await import("playwright-core");
const url=values.url??"http://127.0.0.1:5173";
const shots=values.shots??"docs/screenshots/phase2b1";
const executablePath=process.env.BROWSER_PATH??[
  "C:/Program Files/Google/Chrome/Application/chrome.exe",
  "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
  "/usr/bin/chromium",
].find(existsSync);
const browser=await chromium.launch({executablePath});
const viewport={width:1440,height:900};
const page=await browser.newPage({viewport,reducedMotion:"no-preference",
  ...(values.record?{recordVideo:{dir:".qa/video",size:viewport}}:{})});
page.setDefaultTimeout(90_000);
mkdirSync(shots,{recursive:true});

if (values.record) await page.addInitScript(()=>{
  window.addEventListener("DOMContentLoaded",()=>{
    const dot=document.createElement("span");
    Object.assign(dot.style,{position:"fixed",left:"0",top:"0",width:"12px",height:"12px",
      borderRadius:"50%",border:"1.5px solid white",background:"#2563eb",boxShadow:"0 0 0 1px #1d4ed8",
      zIndex:"9999",pointerEvents:"none",opacity:"0"});
    document.body.append(dot);
    document.addEventListener("pointermove",event=>{
      dot.style.opacity=".9";
      dot.style.transform=`translate(${event.clientX-6}px, ${event.clientY-6}px)`;
    });
  });
});

await page.addInitScript(()=>{
  const segments=new WeakMap(), logs=new WeakMap(), current=new WeakMap();
  const Path=Path2D.prototype, Context=CanvasRenderingContext2D.prototype;
  const {moveTo,lineTo}=Path, {setTransform,stroke}=Context;
  Path.moveTo=function(x,y){
    if (!segments.has(this)) segments.set(this,{pairs:[]});
    segments.get(this).start=[x,y];
    return moveTo.call(this,x,y);
  };
  Path.lineTo=function(x,y){
    const segment=segments.get(this);
    if (segment?.start) segment.pairs.push([...segment.start,x,y]);
    return lineTo.call(this,x,y);
  };
  Context.setTransform=function(...args){
    if (this.canvas.dataset.layer==="graph") {
      const frame={links:[],rings:[]};
      const frames=logs.get(this.canvas)??[];
      frames.push(frame);
      if (frames.length>120) frames.shift();
      logs.set(this.canvas,frames);
      current.set(this.canvas,frame);
    }
    return setTransform.apply(this,args);
  };
  Context.stroke=function(path){
    const frame=current.get(this.canvas);
    if (frame&&this.canvas.dataset.layer==="graph") {
      if (path instanceof Path2D) {
        for (const line of segments.get(path)?.pairs??[]) frame.links.push({line,alpha:this.globalAlpha});
      } else if (this.strokeStyle==="#2563eb") frame.rings.push(this.globalAlpha);
    }
    return stroke.apply(this,arguments);
  };
  window.graphFrames=(canvas,reset=false)=>{
    const frames=logs.get(canvas)??[];
    if (reset) logs.set(canvas,[]);
    return frames;
  };
});

const failures=[], consoleErrors=[], requests=[];
page.on("pageerror",error=>failures.push(error.message));
page.on("console",message=>{if(message.type()==="error") consoleErrors.push(message.text());});
page.on("request",request=>{
  if(request.method()==="POST"&&request.url().includes("/api/")) requests.push({url:request.url(),body:request.postDataJSON()});
});
const button=name=>page.getByRole("button",{name,exact:true});
const combo=name=>page.getByRole("combobox",{name,exact:true});
const graph=page.locator("canvas[data-layer=graph]").first();
const field=(name,role="spinbutton")=>page.getByRole(role,{name,exact:true});
const completed=()=>page.locator(".calculation-status").getByText("Completed",{exact:true}).waitFor();
const updating=()=>page.locator(".calculation-status").getByText("Updating…",{exact:true}).waitFor();
const frames=(reset=false)=>graph.evaluate((canvas,reset)=>window.graphFrames(canvas,reset),reset);
const capture=async(name)=>{
  await page.screenshot({path:`${shots}/${name}.png`});
  if (values.record) await page.waitForTimeout(620);
};
const collect=async ()=>{await page.waitForTimeout(330); return frames(true);};
const endKey=line=>line.slice(2).map(n=>n.toFixed(2)).join(",");
const length=line=>Math.hypot(line[2]-line[0],line[3]-line[1]);
const data=JSON.parse(readFileSync("public/data/spleen.json","utf8"));

async function spot(index) {
  const canvas=await graph.boundingBox();
  const [,x,y]=data.spots[index];
  const xs=data.spots.map(row=>row[1]), ys=data.spots.map(row=>row[2]);
  const x0=Math.min(...xs), x1=Math.max(...xs), y0=Math.min(...ys), y1=Math.max(...ys);
  const scale=Math.min(.85*canvas.width/(x1-x0+data.spacing),.88*canvas.height/(y1-y0+data.spacing));
  return [canvas.x+canvas.width/2+(x-(x0+x1)/2)*scale,canvas.y+canvas.height/2+(y-(y0+y1)/2)*scale];
}

try {
  await page.goto(`${url}/#/workspace/spleen`);
  await button("Graph Lab").click();
  await completed();
  await page.locator(".route-content").evaluate(el=>Promise.all(el.getAnimations().map(animation=>animation.finished.catch(()=>{}))));
  const point=await spot(0);
  await frames(true);
  await page.mouse.move(...point,{steps:5});
  await page.locator('.tooltip[data-open="true"] b').waitFor();
  assert.equal(await page.locator('.tooltip[data-open="true"] b').textContent(),data.spots[0][0]);
  const hovering=await collect();
  assert.ok(hovering.some(frame=>frame.rings.some(alpha=>alpha>.04&&alpha<.76)),"hover ring has intermediate frames");
  await capture("01-hover");
  await page.mouse.click(...point);
  const selected=await collect();
  const steady=selected.at(-1).links;
  assert.equal(steady.length,6);
  const shortest=Math.min(...steady.map(({line})=>length(line)));
  assert.ok(selected.some(frame=>frame.links.some(({line})=>length(line)>.1&&length(line)<shortest*.95)),"edges extend from the selected node");
  assert.ok(selected.every(frame=>frame.links.every(({line})=>Math.hypot(line[0]-steady[0].line[0],line[1]-steady[0].line[1])<.001)));
  await capture("02-local-focus");

  const renderOnly=requests.length;
  await page.getByText("Display settings",{exact:true}).click();
  await field("Edge opacity","slider").fill("65");
  assert.equal(await field("Edge opacity").inputValue(),"65");
  await field("Edge opacity","slider").fill("55");
  await page.getByText("Display settings",{exact:true}).click();
  assert.equal(requests.length,renderOnly,"visual parameters never request a graph");
  await frames(true);

  const k=field("Neighbors (K)","slider");
  const range=await k.boundingBox();
  await page.mouse.move(range.x+range.width*.12,range.y+range.height/2);
  await page.mouse.down();
  await page.mouse.move(range.x+range.width*.43,range.y+range.height/2,{steps:8});
  const newK=Number(await k.inputValue());
  assert.ok(newK>6);
  await completed(); // Light requests can finish during the gesture.
  await page.mouse.up();
  assert.equal(Number(await field("Neighbors (K)").inputValue()),newK);
  const grown=await collect();
  const stableKeys=new Set(steady.map(({line})=>endKey(line)));
  assert.equal(grown.at(-1).links.length,newK);
  assert.ok(grown.some(frame=>frame.links.length>6&&frame.links.some(({alpha})=>alpha>.015&&alpha<.54)
    &&frame.links.filter(({line,alpha})=>stableKeys.has(endKey(line))&&alpha>.54).length===6),"K increase preserves common edges during entry");

  await field("Neighbors (K)").fill("5");
  await field("Neighbors (K)").press("Tab");
  await completed();
  assert.equal(await k.inputValue(),"5");
  const shrinking=await collect();
  assert.equal(shrinking.at(-1).links.length,5);
  assert.ok(shrinking.some(frame=>frame.links.length>5&&frame.links.some(({alpha})=>alpha>.015&&alpha<.54)),"removed edges fade");
  await capture("03-neighbors-commit");

  await combo("Graph type").selectOption("RNA");
  await completed();
  const switched=await collect();
  assert.equal(switched.at(-1).links.length,5);
  assert.ok(switched.some(frame=>frame.links.some(({alpha})=>alpha>.015&&alpha<.54)),"modality transition animates the different edges");
  assert.equal(await graph.getAttribute("data-selected"),data.spots[0][0]);
  await combo("Graph display").selectOption("difference");
  await completed();
  await combo("Graph B").selectOption("Protein");
  await completed();
  await page.getByText("Jaccard similarity",{exact:true}).waitFor();
  await capture("04-difference-view");

  const box=await graph.boundingBox();
  await page.mouse.click(box.x+8,box.y+9);
  await page.mouse.click(...await spot(0)); // Interrupt edge exit with a new selection.
  assert.ok((await collect()).at(-1).links.length>0);
  await page.mouse.click(box.x+8,box.y+9);
  assert.equal(await graph.getAttribute("data-selected"),null);
  const cleared=await collect();
  assert.ok(cleared.some(frame=>frame.links.some(({alpha})=>alpha>.015&&alpha<.54)));
  assert.equal(cleared.at(-1).links.length,0);

  await page.emulateMedia({reducedMotion:"reduce"});
  await page.mouse.click(...await spot(0));
  const reduced=await collect();
  assert.ok(reduced.at(-1).links.length>0);
  assert.ok(reduced.every(frame=>frame.links.every(({alpha})=>Math.abs(alpha-.55)<.005)),"reduced motion jumps to target opacity");
  await page.emulateMedia({reducedMotion:"no-preference"});

  await button("Clustering").click();
  await completed();
  await combo("Analysis modality").selectOption("Fusion");
  await completed();
  await page.locator(".feature-inspector").getByText(/eligible source features/).waitFor();
  const slider=field("RNA weight","slider");
  const weight=await slider.boundingBox();
  const before=requests.length;
  const clusteringRequests=()=>requests.filter(request=>request.url.endsWith("/api/clustering"));
  const beforeClustering=clusteringRequests().length;
  await page.mouse.move(weight.x+weight.width*.55,weight.y+weight.height/2);
  await page.mouse.down();
  await page.mouse.move(weight.x+weight.width*.73,weight.y+weight.height/2,{steps:6});
  await page.getByText("Updates after release",{exact:true}).waitFor();
  await page.waitForTimeout(310);
  assert.equal(requests.length,before,"no heavy requests during a slider drag");
  const picked=await slider.inputValue();
  assert.equal(await field("RNA weight").inputValue(),picked);
  await capture("05-weight-drag");
  await page.mouse.up();
  await completed();
  assert.equal(clusteringRequests().length,beforeClustering+1);
  assert.ok(Math.abs(clusteringRequests().at(-1).body.weights.RNA-Number(picked)/100)<1e-10);

  // Keep a real older response in flight beyond a newer request, then release it.
  let unblock, oldArrived;
  const waiting=new Promise(resolve=>{unblock=resolve;});
  const old=new Promise(resolve=>{oldArrived=resolve;});
  await page.route("**/api/clustering",async route=>{
    if (route.request().postDataJSON().clusters!==5) return route.continue();
    oldArrived();
    await waiting;
    await route.continue().catch(()=>{});
  });
  await field("Clusters","slider").fill("5");
  await old;
  await updating();
  await field("Clusters").fill("7");
  await field("Clusters").press("Enter");
  await completed();
  unblock();
  await page.unrouteAll({behavior:"wait"});
  await page.locator(".cluster-swatches").first().getByText("7",{exact:true}).waitFor();
  assert.equal(await page.locator(".cluster-swatches").first().locator(":scope > :is(span, button)").count(),7);
  await capture("06-clusters-autoupdate");

  await page.route("**/api/clustering",route=>route.fulfill({status:503,json:{detail:{code:"clustering_failed"}}}));
  await field("Clusters","slider").fill("8");
  await page.getByRole("alert").getByText("Clustering failed with these parameters.",{exact:true}).waitFor();
  assert.equal(await page.locator(".cluster-swatches").first().locator(":scope > :is(span, button)").count(),7);
  await capture("07-previous-result-on-error");
  await page.unroute("**/api/clustering");
  await button("Retry analysis").click();
  await completed();
  assert.equal(await page.locator(".cluster-swatches").first().locator(":scope > :is(span, button)").count(),8);

  await button("Compare").click();
  await completed();
  await capture("08-shared-palette");
  await button("Aligned Colors").click();
  await page.waitForTimeout(240);
  await capture("09-aligned-colors");
  assert.deepEqual(failures,[]);
  assert.equal(consoleErrors.length,1,"only the intentionally failed request reports a console error");
  console.log("PASS: Graph Lab interpolation and interruption; reduced motion; direct edits; heavy release; newest result wins; failure retains result and retry recovers.");
  if (values.record) await page.waitForTimeout(1400);
} catch (error) {
  await page.screenshot({path:".qa/phase2b1-interaction-error.png"});
  console.error({failures,consoleErrors});
  throw error;
} finally {
  const video=page.video();
  await page.close();
  if (video) await video.saveAs(`${shots}/scientific-interactions.webm`);
  await browser.close();
}
