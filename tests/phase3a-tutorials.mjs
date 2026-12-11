import assert from "node:assert/strict";
import {existsSync, mkdirSync, readFileSync, writeFileSync} from "node:fs";
import {join} from "node:path";
import {chromium} from "playwright-core";

const base = process.env.STUDIO_URL ?? "http://127.0.0.1:4195";
const output = process.env.STUDIO_TUTORIAL_OUTPUT ?? ".qa/phase3a-tutorials";
const freeGuides = process.env.STUDIO_FREE_GUIDES === "1";
mkdirSync(output,{recursive:true});
const browser = await chromium.launch({executablePath:process.env.BROWSER_PATH ??
  ["C:/Program Files/Google/Chrome/Application/chrome.exe","/usr/bin/chromium"].find(existsSync)});
const tissue = JSON.parse(readFileSync("public/data/hln.json","utf8"));
const bounds = [1,2].map(index => {
  const values = tissue.spots.map(row => row[index]);
  return [Math.min(...values),Math.max(...values)];
});
const report = {kind:"developer browser automation",independent_participants:0,
  browser:browser.version(),viewport:[1440,900],origin:base,lessons:[]};

async function realSpot(page, canvas, zoom = 1) {
  const rect = await canvas.boundingBox();
  const [id,x,y] = tissue.spots[0];
  const [horizontal, vertical] = bounds;
  const scale = zoom * Math.min(.85*rect.width/(horizontal[1]-horizontal[0]+tissue.spacing),
    .88*rect.height/(vertical[1]-vertical[0]+tissue.spacing));
  await page.mouse.click(rect.x+rect.width/2+(x-(horizontal[0]+horizontal[1])/2)*scale,
    rect.y+rect.height/2+(y-(vertical[0]+vertical[1])/2)*scale);
  assert.equal(await canvas.getAttribute("data-selected"),id);
}

const lessons = {
  expression:["explore",5,async t => {
    await t.next(1);
    await t.step(2,()=>t.btn("Protein").click());
    await t.step(3,async()=>{
      await t.btn("Choose feature").click();
      await t.page.getByRole("textbox",{name:"Search features"}).fill("CD3E");
      await t.page.locator(".picker-pop").getByRole("button",{name:"CD3E",exact:true}).click();
    });
    await t.step(4,()=>t.btn("Zoom in").click());
    await t.step(5,()=>realSpot(t.page,t.canvas(),1.25));
  }],
  neighbors:["graph",7,async t => {
    await t.page.getByText("Spatial KNN",{exact:true}).waitFor();
    await t.next(1);
    await t.step(2,()=>t.numeric("graph-k","9"));
    await t.step(3,()=>realSpot(t.page,t.canvas()));
    await t.step(4,()=>t.combo("Graph type").selectOption("RNA"));
    await t.step(5,()=>t.combo("Graph display").selectOption("difference"));
    await t.step(6,()=>t.combo("Graph display").selectOption("agreement"));
    await t.step(7,async()=>{
      await t.combo("Graph display").selectOption("network");
      const node=t.page.locator(".scientific-chart .chart-mark").last();
      await node.focus();
      await t.page.keyboard.press("Enter");
    });
  }],
  fusion:["clustering",5,async t => {
    await t.at(2);
    await t.step(2,()=>t.numeric("clusters","7"));
    await t.step(3,()=>t.combo("Analysis modality").selectOption("Fusion"));
    await t.step(4,()=>t.numeric("weights","75"));
    await t.step(5,()=>t.btn("Compare").click());
  }],
  interpretation:["clustering",6,async t => {
    await t.step(1,()=>t.page.locator(".cluster-swatches button").first().click());
    await t.step(2,()=>t.chart("ranking"));
    await t.step(3,async()=>{
      await t.btn("Choose source feature").click();
      await t.page.getByRole("textbox",{name:"Search source features"}).fill("MS4A1");
      await t.page.locator(".source-feature-picker .picker-pop").getByRole("button",{name:/MS4A1/}).first().click();
    });
    await t.step(4,()=>t.chart("heatmap"));
    await t.step(5,()=>t.chart("dot"));
    await t.step(6,()=>t.chart("box"));
  }],
  region:["clustering",5,async t => {
    let count;
    await t.page.locator("canvas[data-layer=clusters]").first().waitFor();
    await t.page.evaluate(()=>document.fonts.ready);
    await t.step(1,async()=>{
      await t.btn("Rectangle ROI").click();
      await t.canvas().scrollIntoViewIfNeeded();
      const {x,y,width,height}=await t.canvas().boundingBox();
      await t.page.mouse.move(x+.19*width,y+.33*height);
      await t.page.mouse.down();
      await t.page.mouse.move(x+.43*width,y+.61*height,{steps:8});
      await t.page.mouse.up();
      await t.page.waitForFunction(()=>Number(document.querySelector("canvas")?.dataset.roiCount)>0);
      count=Number(await t.canvas().getAttribute("data-roi-count"));
      assert.ok(count>0&&count<tissue.spots.length);
    });
    await t.at(2);
    await t.page.locator("summary").filter({hasText:"Regions of interest"}).click();
    await t.next(2);
    await t.step(3,async()=>{
      await t.page.getByRole("textbox",{name:"ROI name"}).fill("Phase 3A rectangle");
      await t.btn("Save ROI").click();
    });
    await t.step(4,async()=>{
      await t.btn("Clear ROI").click();
      await t.btn("Restore ROI").click();
      assert.equal(Number(await t.canvas().getAttribute("data-roi-count")),count);
    });
    await t.step(5,async()=>{
      const csv=await t.download(()=>t.btn("CSV").click(),"roi.csv");
      assert.equal(csv.toString().trim().split(/\r?\n/).length,count+1);
    });
  }],
  comparison:["compare",6,async t => {
    await t.step(1,()=>t.btn("Shared Palette").click());
    await t.step(2,async()=>{
      await t.btn("Aligned Colors").click();
      await t.combo("Reference result").selectOption("RNA");
    });
    await t.step(3,()=>t.chart("overlap"));
    await t.step(4,async()=>{
      await t.chart("sankey");
      await t.page.locator(".scientific-chart .chart-mark").filter({has:t.page.locator("path")}).first().focus();
      await t.page.keyboard.press("Enter");
    });
    await t.step(5,()=>t.chart("difference"));
    await t.step(6,()=>t.chart("composition"));
  }],
  preserve:["clustering",7,async t => {
    const modal=t.page.getByRole("dialog",{name:"Analysis history"});
    const savedName="Tutorial original classification";
    await t.page.locator(".analysis-plots canvas[data-layer=clusters]").first().waitFor();
    await t.step(1,async()=>{
      await t.btn("Analysis history").click();
      const input=modal.getByRole("textbox",{name:"Analysis name"}).first();
      await input.fill(savedName);
      await input.press("Tab");
      await modal.getByRole("button",{name:"Close",exact:true}).click();
    });
    await t.step(2,()=>t.numeric("clusters","7"));
    const history=async action=>{
      await t.btn("Analysis history").click();
      await modal.getByRole("searchbox",{name:"Search history"}).fill(savedName);
      await modal.getByRole("button",{name:action,exact:true}).click();
    };
    await t.step(3,()=>history("Restore result"));
    await t.step(4,()=>history("Add to Compare"));
    await t.step(5,async()=>{
      await t.page.getByRole("button",{name:"Export figure",exact:true}).first().click();
      const figure=t.page.getByRole("dialog",{name:"Export figure"});
      await figure.getByLabel("Format").selectOption("svg");
      const svg=await t.download(()=>t.btn("Download figure").click(),"history.svg");
      assert.match(svg.toString(),/<svg/);
      await figure.getByRole("button",{name:"Close",exact:true}).click();
    });
    await t.step(6,async()=>{
      await t.page.getByText("Export data",{exact:true}).click();
      const csv=await t.download(()=>t.btn("Labels CSV").click(),"history.csv");
      assert.equal(csv.toString().trim().split(/\r?\n/).length,tissue.spots.length+1);
    });
    await t.step(7,async()=>{
      const config=await t.download(()=>t.btn("Configuration JSON").click(),"history.json");
      const parsed=JSON.parse(config);
      assert.equal(parsed.live.dataset,"hln");
      assert.equal(parsed.live.clusters,6);
    });
  }],
  import:[null,4,async t => {
    const name="Phase 3A synthetic teaching "+Date.now();
    try {
      const form=t.page.getByRole("dialog",{name:"Import dataset"});
      await t.step(1,()=>t.btn("Import dataset").click());
      await t.at(2);
      await t.download(()=>form.getByRole("link",{name:"Download synthetic teaching RNA H5AD"}).click(),"teaching.h5ad");
      await t.next(2);
      await t.step(3,async()=>{
        await form.locator('input[type="file"]').setInputFiles(join(output,"teaching.h5ad"));
        for(const [field,value] of Object.entries({name,species:"Synthetic",tissue:"Teaching only",assay:"Synthetic counts"})){
          await form.locator(`input[name=${field}]`).fill(value);
        }
        await form.getByRole("combobox",{name:"Modality",exact:true}).selectOption("rna");
        await form.getByRole("combobox",{name:"Source matrix state",exact:true}).selectOption("count_like_before_total_log");
        await t.btn("Validate and import").click();
        await t.page.waitForURL(/#\/workspace\/local-/);
      },false);
      await t.coach.getByText("Complete",{exact:true}).waitFor();
    } finally {
      const match=t.page.url().match(/#\/workspace\/(local-[a-z0-9-]+)/);
      if(match){
        await t.page.screenshot({path:join(output,"import.png")});
        await t.page.goto(base+"/#/datasets/"+match[1]);
        const card=t.page.locator(".dataset-card").filter({hasText:name});
        t.page.once("dialog",dialog=>dialog.accept());
        await card.getByRole("button",{name:"Archive local dataset",exact:true}).click();
        await card.waitFor({state:"hidden"});
      }
    }
  }],
};

try {
  for (const [id,[module,total,run]] of Object.entries(lessons)) {
    if(process.argv.length>2&&!process.argv.slice(2).includes(id))continue;
    const context=await browser.newContext({viewport:{width:1440,height:900},acceptDownloads:true,reducedMotion:"reduce"});
    const page=await context.newPage();
    page.setDefaultTimeout(25000);
    const errors=[],requests=[];
    page.on("pageerror",error=>errors.push(error.message));
    page.on("response",response=>{
      if(response.request().method()==="POST"&&response.url().includes("/api/"))requests.push([new URL(response.url()).pathname,response.status()]);
    });
    const coach=page.getByRole("region",{name:"Tutorial progress"});
    const btn=name=>page.getByRole("button",{name,exact:true});
    const combo=name=>page.getByRole("combobox",{name,exact:true});
    const at=index=>coach.getByText(`${index} / ${total}`,{exact:true}).waitFor();
    const started=performance.now();
    const result={id,status:"failed",steps:total,requests};
    try {
      await page.goto(base+(module?`/#/workspace/hln?module=${module}&tutorial=${id}`:"/#/datasets?tutorial=import"));
      if(module)await page.locator("canvas").first().waitFor();
      const t={page,coach,btn,combo,at,
        canvas:()=>page.locator("canvas").first(),
        chart:value=>combo("Chart view").selectOption(value),
        next:async index=>{await at(index);await coach.getByRole("button",{name:"Next",exact:true}).click();},
        step:async(index,action,verify=true)=>{
          await at(index);
          if(freeGuides)assert.ok(await coach.getByRole("button",{name:index===total?"Finish":"Next",exact:true}).isEnabled());
          else assert.equal(await coach.getByRole("button",{name:"Next",exact:true}).count(),0);
          await action();
          if(verify)await (index===total?coach.getByText("Complete",{exact:true}).waitFor():at(index+1));
        },
        numeric:async(anchor,value)=>{
          const field=page.locator(`[data-guide="${anchor}"]`).getByRole("spinbutton").first();
          await field.fill(value);
          await field.press("Enter");
        },
        download:async(action,name)=>{
          const [download]=await Promise.all([page.waitForEvent("download"),action()]);
          assert.equal(await download.failure(),null);
          await download.saveAs(join(output,name));
          return readFileSync(join(output,name));
        }};
      await run(t);
      if(id!=="import"){
        await coach.getByText("Complete",{exact:true}).waitFor();
        await page.screenshot({path:join(output,id+".png")});
        await coach.getByRole("button",{name:"Done",exact:true}).click();
      }
      assert.deepEqual(errors,[]);
      result.status="passed";
    } catch(error) {
      result.error=String(error);
      await page.screenshot({path:join(output,id+"-error.png")}).catch(()=>{});
    } finally {
      result.elapsed_seconds=(performance.now()-started)/1000;
      report.lessons.push(result);
      writeFileSync(join(output,"report.json"),JSON.stringify(report,null,2)+"\n");
      console.log(id,result.status,result.error??"");
      await context.close();
    }
  }
} finally {
  await browser.close();
}
process.exitCode=report.lessons.some(lesson=>lesson.status!=="passed")?1:0;
