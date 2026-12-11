import {existsSync,writeFileSync} from "node:fs";
import {parseArgs} from "node:util";
import {chromium} from "playwright-core";
import {neighborhoodAgreement} from "../src/neighborhood.ts";

const {values}=parseArgs({options:{url:{type:"string"},output:{type:"string"}}});
const url=values.url??"http://127.0.0.1:5173";
const executablePath=process.env.BROWSER_PATH??["C:/Program Files/Google/Chrome/Application/chrome.exe","/usr/bin/chromium"].find(existsSync);
const browser=await chromium.launch({executablePath});
const p=await browser.newPage({viewport:{width:1440,height:900},deviceScaleFactor:2,reducedMotion:"reduce"});
const timings={browser:browser.version(),deviceScaleFactor:2,dataset:"brain-atac",positions:9215};
try{
  await p.goto(url+"/#/workspace/brain-atac");
  const canvas=p.locator(".workbench canvas").first();
  await canvas.waitFor();
  const box=await canvas.boundingBox(), x=box.x+box.width*.45,y=box.y+box.height*.45;
  const nextFrame=()=>p.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve()))));
  async function timed(operation){
    const start=performance.now();
    await operation();await nextFrame();
    return +((performance.now()-start).toFixed(1));
  }
  timings.wheelAndPaint_ms=await timed(async()=>{await p.mouse.move(x,y);await p.mouse.wheel(0,-145);});
  timings.panTenPointerSteps_ms=await timed(async()=>{await p.mouse.move(x,y);await p.mouse.down();await p.mouse.move(x+42,y+55,{steps:10});await p.mouse.up();});
  await p.getByRole("button",{name:"Lasso ROI",exact:true}).click();
  timings.lassoGestureAndPaint_ms=await timed(async()=>{
    await p.mouse.move(x-38,y-45);await p.mouse.down();
    for(const [dx,dy] of [[110,-30],[105,85],[-40,100],[-38,-45]])await p.mouse.move(x+dx,y+dy,{steps:6});
    await p.mouse.up();
  });
  timings.selectedPositions=Number(await canvas.getAttribute("data-roi-count"));
  const [a,b]=await Promise.all(["Spatial","RNA"].map(async modality=>{
    const response=await fetch(url+"/api/graph",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({dataset:"brain-atac",modality,k:6})});
    if(!response.ok)throw Error("Graph request failed.");
    return response.json();
  }));
  timings.graphRequest_ms=[a.request_ms,b.request_ms];
  const source=neighborhoodAgreement.toString();
  const measurements=await p.evaluate(({a,b,source})=>{
    const calculation=(0,eval)("("+source+")");
    const start=performance.now(),values=calculation(a,b);
    return {ms:performance.now()-start,valid:values.filter(value=>value!==null).length};
  },{a,b,source});
  timings.jaccardBrowser_ms=measurements.ms;
  if(measurements.valid!==timings.positions||!timings.selectedPositions)throw Error("Incomplete brain performance check.");
  if(values.output)writeFileSync(values.output,JSON.stringify(timings,null,2));
  console.log(JSON.stringify(timings));
}finally{await browser.close();}
