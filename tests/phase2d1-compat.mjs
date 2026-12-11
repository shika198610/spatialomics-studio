import assert from "node:assert/strict";
import {writeFileSync} from "node:fs";
import {parseArgs} from "node:util";

const {values}=parseArgs({options:{url:{type:"string"},browsers:{type:"string"},output:{type:"string"},engine:{type:"string"}}});
if(values.browsers)process.env.PLAYWRIGHT_BROWSERS_PATH=values.browsers;
const {firefox,webkit}=await import("playwright-core");
const url=values.url??"http://127.0.0.1:4195";
const report=[];
for(const engine of [firefox,webkit].filter(item=>!values.engine||item.name()===values.engine)){
  let browser;
  try{
    browser=await engine.launch();
    const name=engine.name(),version=browser.version();
    const page=await browser.newPage({viewport:{width:1366,height:768},reducedMotion:"reduce"});
    page.setDefaultTimeout(30_000);
    const errors=[];
    page.on("pageerror",error=>errors.push(error.message));
    await page.goto(url+"/");
    await page.getByRole("heading",{name:/Explore biology/}).waitFor();
    await page.locator("header nav").getByRole("link",{name:"Datasets",exact:true}).click();
    await page.locator(".dataset-card").last().waitFor();
    assert.equal(await page.locator(".dataset-card").count(),6);
    await page.locator("header nav").getByRole("link",{name:"Workspace",exact:true}).click();
    const view=page.getByRole("combobox",{name:"Chart view",exact:true});
    await view.selectOption("multi");
    assert.equal(await page.locator(".route-content canvas").count(),2);
    await page.getByRole("button",{name:"Quick tour",exact:true}).click();
    await page.getByRole("region",{name:"Tutorial progress"}).waitFor();
    await page.keyboard.press("Escape");
    await page.getByRole("region",{name:"Tutorial progress"}).waitFor({state:"hidden"});
    await page.getByRole("button",{name:"Graph Lab",exact:true}).click();
    const graph=page.getByRole("combobox",{name:"Graph display",exact:true});
    await graph.selectOption("agreement");
    await page.locator("canvas[data-layer=metric]").waitFor();
    await page.getByRole("button",{name:"Dark theme",exact:true}).click();
    await page.locator("header nav").getByRole("link",{name:"Methods",exact:true}).click();
    await page.locator("#knn").getByRole("slider",{name:"Teaching neighbors",exact:true}).fill("5");
    assert.equal(await page.locator("#knn line").count(),5);
    const navOffset=await page.locator("header nav").evaluate(nav=>{
      const rect=nav.getBoundingClientRect();
      return Math.abs(rect.left+rect.width/2-innerWidth/2);
    });
    assert.ok(navOffset<2);
    assert.deepEqual(errors,[]);
    report.push({engine:name,version,status:"pass",navOffset});
    console.log("PASS",name,version);
  }catch(error){
    report.push({engine:engine.name(),status:"fail",reason:error.message});
    console.error(engine.name(),error.message);
    process.exitCode=1;
  }finally{await browser?.close();}
}
if(values.output)writeFileSync(values.output,JSON.stringify(report,null,2)+"\n");
