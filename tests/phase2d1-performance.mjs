import assert from "node:assert/strict";
import {existsSync,readFileSync,writeFileSync} from "node:fs";
import {parseArgs} from "node:util";
import {chromium} from "playwright-core";

const {values}=parseArgs({options:{url:{type:"string"},output:{type:"string"}}});
const url=values.url??"http://127.0.0.1:4195";
const data=JSON.parse(readFileSync("public/data/brain-atac.json","utf8"));
const browser=await chromium.launch({executablePath:process.env.BROWSER_PATH??[
  "C:/Program Files/Google/Chrome/Application/chrome.exe","/usr/bin/chromium"].find(existsSync)});
const viewport={width:1440,height:900};
const page=await browser.newPage({viewport,deviceScaleFactor:2});
page.setDefaultTimeout(95_000);
const ranges={browser:browser.version(),viewport,deviceScaleFactor:2,slice:"brain-atac",positions:data.spots.length};
await page.addInitScript(()=>{
  window.sampleLongTasks=[];
  new PerformanceObserver(entries=>window.sampleLongTasks.push(...entries.getEntries().map(task=>({
    start_ms:+task.startTime.toFixed(1),duration_ms:+task.duration.toFixed(1),
  })))).observe({type:"longtask",buffered:true});
});
const frames=()=>page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve()))));
const time=async operation=>{
  const start=performance.now();
  await operation();await frames();
  return +(performance.now()-start).toFixed(1);
};
const btn=name=>page.getByRole("button",{name,exact:true});
const combo=name=>page.getByRole("combobox",{name,exact:true});
const ready=()=>page.locator(".calculation-status").getByText("Completed",{exact:true}).waitFor();
const canvas=()=>page.locator("canvas").first();

try{
  await page.goto(url+"/#/workspace/brain-atac");
  await canvas().waitFor();
  await page.evaluate(()=>document.fonts.ready);
  await frames();
  const box=await canvas().boundingBox(),x=box.x+box.width*.45,y=box.y+box.height*.45;
  await page.mouse.move(x,y);
  ranges.firstWheel_ms=await time(()=>page.mouse.wheel(0,-145));
  ranges.warmWheels_ms=[];
  for(let i=0;i<5;i++)ranges.warmWheels_ms.push(await time(()=>page.mouse.wheel(0,i%2?90:-90)));
  ranges.panTenSteps_ms=await time(async()=>{
    await page.mouse.down();await page.mouse.move(x+42,y+55,{steps:10});await page.mouse.up();
  });
  await btn("Lasso ROI").click();
  ranges.lasso_ms=await time(async()=>{
    await page.mouse.move(x-38,y-45);await page.mouse.down();
    for(const [dx,dy] of [[110,-30],[105,85],[-40,100],[-38,-45]])await page.mouse.move(x+dx,y+dy,{steps:6});
    await page.mouse.up();
  });
  ranges.roiCount=Number(await canvas().getAttribute("data-roi-count"));
  assert.ok(ranges.roiCount>0);
  await btn("Clear ROI").click();
  await btn("Select spot").click();
  await btn("Reset view").click();
  await btn("Graph Lab").click();
  await ready();
  const chart=await canvas().boundingBox(),[,sx,sy]=data.spots[0];
  const xs=data.spots.map(row=>row[1]),ys=data.spots.map(row=>row[2]);
  const x0=Math.min(...xs),x1=Math.max(...xs),y0=Math.min(...ys),y1=Math.max(...ys);
  const scale=Math.min(.85*chart.width/(x1-x0+data.spacing),.88*chart.height/(y1-y0+data.spacing));
  const point=[chart.x+chart.width/2+(sx-(x0+x1)/2)*scale,chart.y+chart.height/2+(sy-(y0+y1)/2)*scale];
  ranges.hoverAndTooltip_ms=await time(async()=>{await page.mouse.move(...point);await page.locator(".tooltip[data-open=true]").waitFor();});
  ranges.selectAndFirstEdgeFrames_ms=await time(()=>page.mouse.click(...point));
  assert.equal(await canvas().getAttribute("data-edges"),"6");
  await combo("Graph display").selectOption("difference");await ready();
  ranges.warmGraphPairToAgreement_ms=await time(async()=>{
    await combo("Graph display").selectOption("agreement");await page.locator("canvas[data-layer=metric]").waitFor();
  });
  ranges.warmGraphPairToNetwork_ms=await time(async()=>{
    await combo("Graph display").selectOption("network");await page.locator("[data-network-node]").nth(2).waitFor();
  });
  ranges.secondHopLayout_ms=await time(()=>page.getByRole("checkbox",{name:"Second hop"}).check());
  ranges.theme_ms=await time(()=>btn("Dark theme").click());
  await btn("Analysis history").click();
  await page.waitForFunction(()=>[...document.querySelectorAll(".history-record button")]
    .some(node=>node.textContent==="Restore result"&&!node.disabled));
  ranges.historyRestore_ms=await time(()=>btn("Restore result").first().click());
  ranges.longTasks=await page.evaluate(()=>window.sampleLongTasks);
  if(values.output)writeFileSync(values.output,JSON.stringify(ranges,null,2)+"\n");
  console.log(JSON.stringify(ranges,null,2));
}finally{await browser.close();}
