import assert from "node:assert/strict";
import {existsSync,mkdirSync,readFileSync,writeFileSync} from "node:fs";
import {chromium} from "playwright-core";

const base=process.env.STUDIO_URL??"http://127.0.0.1:4195";
const output=process.env.STUDIO_POLISH_OUTPUT??"docs/screenshots/final-polish";
const recording=process.env.STUDIO_RECORD==="1";
const viewport={width:1440,height:900};
if(recording)process.env.PLAYWRIGHT_BROWSERS_PATH??=".qa/encoders";
mkdirSync(output,{recursive:true});
const browser=await chromium.launch({executablePath:process.env.BROWSER_PATH??
  ["C:/Program Files/Google/Chrome/Application/chrome.exe","/usr/bin/chromium"].find(existsSync)});
const result={browser:browser.version(),source:"developer-operated Chrome automation",checks:[],performance:[]};

async function run(name,script){
  const context=await browser.newContext({viewport,acceptDownloads:true,...(recording?{recordVideo:{dir:".qa/polish-recordings",size:viewport}}:{})});
  const page=await context.newPage();
  const issues=[];
  page.on("pageerror",error=>issues.push(error.message));
  page.setDefaultTimeout(20_000);
  if(recording)await page.addInitScript(()=>{
    window.addEventListener("DOMContentLoaded",()=>{
      const pointer=document.createElement("div");
      Object.assign(pointer.style,{position:"fixed",zIndex:"500",left:"0",top:"0",width:"14px",height:"14px",
        background:"#2563eb",border:"2px solid white",borderRadius:"50%",pointerEvents:"none",display:"none"});
      document.body.append(pointer);
      document.addEventListener("pointermove",event=>{
        pointer.style.display="block";
        pointer.style.transform=`translate(${event.clientX-7}px,${event.clientY-7}px)`;
      });
    });
  });
  const btn=label=>page.getByRole("button",{name:label,exact:true});
  const canvas=()=>page.locator(".workbench:visible canvas:visible").first();
  const coach=page.getByRole("region",{name:"Tutorial progress"});
  const at=(step,total)=>coach.getByText(step+" / "+total,{exact:true}).waitFor();
  const shot=async(label,fullPage=false)=>{
    await page.evaluate(()=>document.fonts.ready);
    await page.screenshot({path:output+"/"+label+".png",fullPage,animations:"disabled"});
    if(recording)await page.waitForTimeout(1050);
  };
  const beat=(time=650)=>recording?page.waitForTimeout(time):Promise.resolve();
  const source=id=>JSON.parse(readFileSync("public/data/"+id+".json","utf8"));
  function route(hash){return page.goto(base+"/#/"+hash);}
  async function stable(){
    await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
  }
  const actions={page,context,btn,canvas,coach,at,shot,source,route,stable,beat};
  try{
    await script(actions);
    assert.deepEqual(issues,[]);
    result.checks.push({name,status:"passed"});
  }catch(error){
    result.checks.push({name,status:"failed",message:String(error)});
    await shot(name+"-error").catch(()=>{});
  }finally{
    const video=page.video();
    await context.close();
    if(recording)await video?.saveAs(output+"/"+name+".webm");
    writeFileSync(output+"/browser-results.json",JSON.stringify(result,null,2)+"\n");
  }
}

async function measure(t,label,operation){
  const start=performance.now();
  await operation();
  await t.stable();
  result.performance.push({label,milliseconds:+(performance.now()-start).toFixed(1)});
}

async function flash(t,name){
  await t.btn(name).click();
  const attributes=await t.canvas().evaluate(canvas=>({tool:canvas.dataset.tool,cursor:getComputedStyle(canvas).cursor}));
  assert.ok(attributes.cursor);
  return attributes;
}

async function rectangle(t,left,top,right,bottom){
  await t.btn("Rectangle ROI").click();
  const box=await t.canvas().boundingBox();
  await t.page.mouse.move(box.x+box.width*left,box.y+box.height*top);
  await t.page.mouse.down();
  await t.page.mouse.move(box.x+box.width*right,box.y+box.height*bottom,{steps:10});
  await t.page.mouse.up();
  await t.page.waitForFunction(()=>Number(document.querySelector(".workbench:not([style*='display: none']) canvas")?.dataset.roiCount)>0);
  return Number(await t.canvas().getAttribute("data-roi-count"));
}

const tests={
  "a-learn-tutorial":async t=>{
    const {page,btn,route,shot,at,coach}=t;
    await measure(t,"Learn navigation and first two presentation frames",()=>route("learn"));
    assert.equal(await page.locator(".learn-card").count(),4);
    const navigation=await page.locator(".site-header nav").boundingBox();
    assert.ok(Math.abs(navigation.x+navigation.width/2-viewport.width/2)<=2.5);
    await shot("01-learn",true);
    await page.locator(".learn-card").filter({hasText:"Quick Start"}).click();
    await shot("02-quick-start");
    await btn("Start workspace tour").click();await at(1,7);
    await shot("07-coach");
    await btn("Exit tutorial").click();
    await route("learn/tutorials");
    await shot("03-guided-workflows",true);
    await page.getByRole("button",{name:/Explore spatial expression/}).click();
    await at(1,5);
    await btn("Next").click();await at(2,5);
    await t.beat();
    await page.getByLabel("Continue automatically after actions").uncheck();
    await btn("Protein").click();
    await coach.getByText("Action completed",{exact:true}).waitFor();
    await page.waitForTimeout(250);await at(2,5);
    await btn("Next").click();await at(3,5);
    await btn("Exit tutorial").click();
    await btn("Task tutorials").click();
    await page.getByRole("dialog",{name:"Task tutorials"}).waitFor();
    await shot("06-tutorial-center");
    await page.getByRole("dialog").getByRole("button",{name:/Explore spatial expression/}).click();
    await at(3,5);
    await t.beat();
    await btn("Back").click();await at(2,5);
    await page.getByLabel("Continue automatically after actions").check();
    await btn("Next").click();await at(3,5);
    await btn("Choose feature").click();await page.getByRole("textbox",{name:"Search features"}).fill("CD3E");
    await page.locator(".picker-pop").getByRole("button",{name:"CD3E",exact:true}).click();await at(4,5);
    await t.beat();
    await page.route("**/api/health",r=>r.abort());
    await page.waitForTimeout(175);
    await btn("Next").click();await at(5,5);
    await page.waitForTimeout(175);await btn("Finish").click();
    await coach.getByText("Walkthrough reviewed",{exact:true}).waitFor();
    const evidence=await page.evaluate(()=>JSON.parse(localStorage.getItem("studio-guide-lessons")).expression);
    assert.deepEqual(evidence.practiced,[1,2]);assert.deepEqual(evidence.skipped,[3,4]);
    await btn("Done").click();
    await page.unroute("**/api/health");
    await route("learn/examples");await shot("04-analysis-examples",true);
    const [popup]=await Promise.all([page.waitForEvent("popup"),page.getByRole("article").filter({hasText:"Paired spatial expression"})
      .getByRole("link",{name:"Open in workspace"}).click()]);
    await popup.locator('[data-example="expression"] .explore-plots canvas').nth(1).waitFor();await popup.close();
    for(const [dataset,id,mode] of [["hln","neighborhood","graph"],["hln","fusion","clustering"],["brain-atac","chromatin","explore"],
      ["hln","region","clustering"],["hln","comparison","compare"]]){
      await route("workspace/"+dataset+"?module="+mode+"&example="+id);
      await page.locator(`[data-example="${id}"]`).waitFor();
      if(id==="region")await page.waitForFunction(()=>Number(document.querySelector('[data-example="region"] canvas')?.dataset.roiCount)===277);
      if(id==="neighborhood")await page.locator('[data-example="neighborhood"] canvas[data-layer="metric"]').waitFor({timeout:100_000});
      if(id==="fusion")await page.locator('[data-example="fusion"] canvas[data-layer="clusters"]').first().waitFor({timeout:100_000});
    }
  },
  "b-scientific-canvas":async t=>{
    const {page,btn,canvas,shot,route,source}=t;
    await route("workspace/brain-atac");
    await canvas().waitFor();
    if(await btn("Skip tour").count())await btn("Skip tour").click();
    await btn("Zoom in").click();await btn("Zoom in").click();await btn("Zoom in").click();
    const s=source("brain-atac"),xs=s.spots.map(r=>r[1]),ys=s.spots.map(r=>r[2]);
    const lo=[Math.min(...xs),Math.min(...ys)],hi=[Math.max(...xs),Math.max(...ys)];
    const box=await canvas().boundingBox(),zoom=Number(await canvas().getAttribute("data-zoom"));
    const scale=zoom*Math.min(.85*box.width/(hi[0]-lo[0]+s.spacing),.88*box.height/(hi[1]-lo[1]+s.spacing));
    const actual=s.spots.map(([id,x,y])=>[id,box.x+box.width/2+(x-(lo[0]+hi[0])/2)*scale,box.y+box.height/2+(y-(lo[1]+hi[1])/2)*scale])
      .filter(([,x,y])=>x>box.x+40&&x<box.x+box.width-45&&y>box.y+40&&y<box.y+box.height-45);
    assert.ok(actual.length>100);
    const [id,x,y]=actual[Math.floor(actual.length/2)];
    await page.mouse.move(x,y);
    await page.waitForFunction(id=>document.querySelector(".explore-plots canvas")?.dataset.candidate===id,id);
    await t.beat();
    await page.mouse.click(x,y);
    assert.equal(await canvas().getAttribute("data-selected"),id);
    let found=null;
    const direct=Math.max(3,Math.min(13,s.spacing*.43*scale));
    for(const [key,a,b] of actual.slice(20,90)){
      for(const [dx,dy] of [[-1,-1],[1,1],[1,-1],[-1,1]]){
        const px=a+(direct+1)*dx/Math.sqrt(2),py=b+(direct+1)*dy/Math.sqrt(2);
        if(actual.every(([,u,v])=>Math.hypot(px-u,py-v)>direct)){found={px,py};break;}
      }
      if(found)break;
    }
    assert.ok(found,"measured gaps exist at this zoom");
    const {px,py}=found;
    await page.mouse.move(px,py);
    const gap=await canvas().getAttribute("data-candidate");
    await t.beat();
    assert.ok(gap);await page.mouse.click(px,py);assert.equal(await canvas().getAttribute("data-selected"),gap);
    await page.mouse.move(px+0.1,py+0.1);
    await shot("08-smart-candidate");
    await page.getByLabel("Interface settings").click();
    await page.getByLabel("Smart Point Picking").uncheck();
    await page.getByLabel("Interface settings").click();
    await page.mouse.move(px,py);
    assert.equal(await canvas().getAttribute("data-candidate"),null);
    await t.beat();
    await page.mouse.click(px,py);assert.equal(await canvas().getAttribute("data-selected"),null);
    await page.getByLabel("Interface settings").click();await page.getByLabel("Smart Point Picking").check();
    await page.getByLabel("Interface settings").click();
    await btn("Dark theme").click();await page.mouse.move(px,py);
    assert.ok(await canvas().getAttribute("data-candidate"));
    const modes=[["Pan tool","pan"],["Rectangle ROI","rectangle"],["Lasso ROI","lasso"],["Select spot","select"]];
    for(const [label,value] of modes){
      assert.equal((await flash(t,label)).tool,value);
      await t.beat(470);
    }
    await page.mouse.move(px,py);
    await canvas().evaluate(element=>element.focus({preventScroll:true}));
    await page.keyboard.press("Tab");await page.evaluate(()=>document.activeElement.blur());
    await page.mouse.move(px,py);
    await page.keyboard.down("Space");
    assert.equal(await canvas().getAttribute("data-tool"),"pan");
    await page.mouse.down();await page.mouse.move(px+20,py+18,{steps:8});
    assert.equal(await canvas().getAttribute("data-dragging"),"true");
    await shot("09-canvas-cursor");
    await page.mouse.up();await page.keyboard.up("Space");
    assert.equal(await canvas().getAttribute("data-tool"),"select");
    const timings=[];
    for(const [,u,v] of actual.slice(18,42)){
      const start=performance.now();await page.mouse.move(u,v);await t.stable();timings.push(performance.now()-start);
    }
    timings.sort((a,b)=>a-b);
    result.performance.push({label:"Brain ATAC pointer move and two animation frames",sample:timings.length,
      median_ms:+timings[Math.floor(timings.length/2)].toFixed(1),p95_ms:+timings[Math.ceil(.95*timings.length)-1].toFixed(1)});
    await btn("Reset view").click();
    await t.stable();
    const reset=await canvas().boundingBox();
    await page.mouse.click(reset.x+14,reset.y+14);
    assert.equal(await canvas().getAttribute("data-selected"),null);
  },
  "c-workspace-state":async t=>{
    const {page,btn,canvas,shot,route}=t;
    await route("workspace/thymus");await canvas().waitFor();
    if(await btn("Skip tour").count())await btn("Skip tour").click();
    await btn("Choose feature").click();await page.getByRole("textbox",{name:"Search features"}).fill("Cd3");
    const search=page.locator(".picker-pop").getByRole("button",{name:/Cd3/}).first();
    await search.click();const feature=await canvas().getAttribute("data-feature");
    await btn("Zoom in").click();const zoom=await canvas().getAttribute("data-zoom");
    const explore=await rectangle(t,.31,.31,.57,.59);
    await t.beat();
    await measure(t,"Switch to an independent clustering panel",()=>btn("Clustering").click());
    await page.locator('canvas[data-layer="clusters"]').first().waitFor({timeout:100_000});
    assert.equal(await canvas().getAttribute("data-roi-count"),"0");
    await t.beat();
    const clustering=await rectangle(t,.43,.36,.70,.63);assert.notEqual(explore,clustering);
    await btn("Explore").click();assert.equal(await canvas().getAttribute("data-feature"),feature);
    assert.equal(await canvas().getAttribute("data-zoom"),zoom);
    assert.equal(await canvas().getAttribute("data-roi-count"),String(explore));
    await shot("13-independent-state");
    await page.getByText("Independent",{exact:true}).click();
    await page.getByLabel("Link workspace modules").check();await page.getByLabel("Current ROI").check();
    await shot("12-link-options");await btn("Clustering").click();
    await page.waitForFunction(q=>[...document.querySelectorAll('canvas[data-layer="clusters"]')].length===2&&
      [...document.querySelectorAll('canvas[data-layer="clusters"]')].every(p=>Number(p.dataset.roiCount)===q),explore);
    await t.beat();
    await page.getByLabel("Link workspace modules").uncheck();
    assert.equal(await canvas().getAttribute("data-roi-count"),String(clustering));
    await t.beat();
    await page.getByText("Independent",{exact:true}).click();await btn("Explore").click();
    await page.locator("summary").filter({hasText:"Regions of interest"}).click();
    await page.getByRole("textbox",{name:"ROI name"}).fill("Polish acceptance region");await btn("Save ROI").click();
    const stored=await page.evaluate(()=>JSON.parse(localStorage.getItem("studio-roi:thymus"))[0].ids);
    assert.equal(stored.length,explore);
    page.once("dialog",dialog=>dialog.accept());
    await page.getByLabel("Apply ROI in another module").first().selectOption("clustering");
    await page.waitForFunction(q=>document.querySelector(".analysis-plots canvas")?.dataset.roiCount===String(q),explore);
    await shot("14-roi-transfer");
    await btn("Clear ROI").click();assert.equal(await canvas().getAttribute("data-roi-count"),"0");
    const stillSaved=await page.evaluate(()=>JSON.parse(localStorage.getItem("studio-roi:thymus"))[0].ids);
    assert.deepEqual(stillSaved,stored);
    await page.getByRole("combobox",{name:"Dataset",exact:true}).selectOption("hln");
    await page.locator('.dataset-switch:visible').evaluate(node=>node.value);
    await page.waitForURL(/workspace\/hln/);await canvas().waitFor();
    assert.equal(await canvas().getAttribute("data-roi-count"),"0");
  },
  "d-visual-polish":async t=>{
    const {page,btn,shot,route}=t;
    await route("datasets");await page.locator(".dataset-card").last().waitFor();
    assert.equal(await page.getByRole("combobox",{name:"Species",exact:true}).count(),0);
    const modalities=page.getByRole("group",{name:"Filter by modality"});
    await modalities.getByRole("button",{name:"Histone",exact:true}).click();assert.equal(await page.locator(".dataset-card").count(),2);
    await shot("15-dataset-filters",true);
    await modalities.getByRole("button",{name:"All",exact:true}).click();
    await page.getByRole("searchbox",{name:"Search datasets"}).fill("mouse");
    assert.equal(await page.locator(".dataset-card").count(),5);
    await route("methods?demo=knn");await page.locator("#knn").waitFor();
    await shot("05-methods-reference",true);
    const neighbor=page.getByRole("spinbutton",{name:"Teaching neighbors"});
    await neighbor.fill("5");await neighbor.press("Enter");await page.waitForTimeout(300);
    assert.equal(await page.locator("#knn [data-demo-edge]").count(),5);
    await shot("16-method-motion");
    await page.locator("#knn").getByRole("button",{name:"Reset",exact:true}).click();await page.waitForTimeout(300);
    assert.equal(await page.locator("#knn [data-demo-edge]").count(),3);
    await route("workspace/hln");await t.canvas().waitFor();
    if(await btn("Skip tour").count())await btn("Skip tour").click();
    assert.equal(await page.locator("html").getAttribute("data-density"),"comfortable");
    await shot("10-density-comfortable");
    for(const density of ["compact","spacious"]){
      await page.getByLabel("Interface settings").click();
      await page.getByLabel("Interface density").selectOption(density);
      await page.getByLabel("Interface settings").click();
      await shot("11-density-"+density);
    }
    await page.reload();assert.equal(await page.locator("html").getAttribute("data-density"),"spacious");
    await btn("Dark theme").click();await btn("切换到中文").click();
    await route("learn");await shot("17-learn-dark-zh",true);
    for(const [width,height] of [[1920,1080],[1440,900],[1366,768],[1280,720],[768,900],[390,844]]){
      await page.setViewportSize({width,height});await t.stable();
      const scroll=await page.evaluate(()=>document.documentElement.scrollWidth);
      assert.ok(scroll<=width+2,`Learn overflows at ${width}: ${scroll}`);
      if(width===390)await shot("18-learn-mobile",true);
    }
  },
  "e-manual-and-offline":async t=>{
    const {page,btn,route,at,coach}=t;
    await page.route("**/api/**",route=>route.abort());
    const lessons=[
      ["expression","workspace/hln?module=explore",5],["neighbors","workspace/hln?module=graph",7],
      ["fusion","workspace/hln?module=clustering",5],["interpretation","workspace/hln?module=clustering",6],
      ["region","workspace/hln?module=clustering",5],["comparison","workspace/hln?module=compare",6],
      ["preserve","workspace/hln?module=clustering",7],["import","datasets?",4],
    ];
    for(const [id,address,count] of lessons){
      await route(address+(address.endsWith("?")?"":"&")+"tutorial="+id);
      await at(1,count);
      for(let step=1;step<=count;step++){
        await page.waitForTimeout(175);await at(step,count);
        await btn(step===count?"Finish":"Next").click();
      }
      await coach.getByText("Walkthrough reviewed",{exact:true}).waitFor();
      const progress=await page.evaluate(key=>JSON.parse(localStorage.getItem("studio-guide-lessons"))[key],id);
      assert.equal(progress.viewed.length,count);
      assert.equal(progress.practiced.length,0);
      assert.ok(progress.skipped.length>0);
      await btn("Done").click();
    }
    await route("learn/tutorials");
    const expression=page.locator(".guide-card").filter({hasText:"Explore spatial expression"});
    await expression.getByRole("button",{name:"Restart",exact:true}).click();
    await at(1,5);
    const progress=await page.evaluate(()=>JSON.parse(localStorage.getItem("studio-guide-lessons")).expression);
    assert.deepEqual(progress.viewed,[0]);
  },
  "f-coordinate-views":async t=>{
    const {page,btn,route,canvas,shot,source}=t;
    for(const id of ["hln","spleen","thymus","brain-atac","brain-h3k27ac","brain-h3k4me3"]){
      await route("workspace/"+id);await canvas().waitFor();
      const input=source(id);
      assert.equal(await canvas().getAttribute("data-feature"),input.default.RNA);
      if(id==="brain-h3k4me3")await measure(t,"Brain H3K4me3 zoom and two animation frames",()=>btn("Zoom in").click());
    }
    await route("workspace/hln?module=graph&example=neighborhood");
    await page.locator('[data-example="neighborhood"] canvas[data-layer="metric"]').waitFor({timeout:100_000});
    await page.getByRole("combobox",{name:"Graph display",exact:true}).selectOption("network");
    const network=page.locator("[data-network-canvas]:visible");
    const node=network.locator("[data-network-node] circle").nth(2);
    const box=await node.boundingBox();
    assert.ok(box);
    await page.mouse.move(box.x+box.width/2,box.y+box.height/2);
    const candidate=await network.getAttribute("data-candidate");
    assert.ok(candidate);
    await page.mouse.click(box.x+box.width/2,box.y+box.height/2);
    assert.equal(await canvas().getAttribute("data-selected"),candidate);
    await shot("19-network-candidate");
    const payload=page.waitForResponse(r=>r.url().endsWith("/api/clustering")&&r.ok());
    await route("workspace/hln?module=clustering&example=fusion");
    const clusters=await (await payload).json();
    const chart=page.locator("canvas[aria-label='UMAP clusters']:visible");
    await chart.waitFor();
    const rect=await chart.boundingBox();
    const xs=clusters.embedding.map(p=>p[0]),ys=clusters.embedding.map(p=>-p[1]);
    const width=Math.max(...xs)-Math.min(...xs),height=Math.max(...ys)-Math.min(...ys);
    const spacing=Math.max(width,height,.01)/Math.sqrt(xs.length)*.6;
    const scale=Math.min(rect.width*.85/(width+spacing),rect.height*.88/(height+spacing));
    const midpoint=[(Math.max(...xs)+Math.min(...xs))/2,(Math.max(...ys)+Math.min(...ys))/2];
    const x=rect.x+rect.width/2+(xs[17]-midpoint[0])*scale,y=rect.y+rect.height/2+(ys[17]-midpoint[1])*scale;
    await page.mouse.move(x,y);
    const match=await chart.getAttribute("data-candidate");
    assert.ok(match);
    await page.mouse.click(x,y);
    assert.equal(await chart.getAttribute("data-selected"),match);
    assert.equal(await canvas().getAttribute("data-selected"),match);
    await shot("20-umap-candidate");
  },
};

try{
  for(const [name,task] of Object.entries(tests)){
    if(process.argv.length===2||process.argv.slice(2).some(part=>name.startsWith(part)))await run(name,task);
  }
}finally{await browser.close();}
console.log(JSON.stringify(result,null,2));
process.exitCode=result.checks.some(item=>item.status==="failed")?1:0;
