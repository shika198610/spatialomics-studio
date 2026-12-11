import {existsSync,mkdirSync} from "node:fs";
import {parseArgs} from "node:util";
const {values}=parseArgs({options:{url:{type:"string"},shots:{type:"string"},encoders:{type:"string"}}});
if(values.encoders)process.env.PLAYWRIGHT_BROWSERS_PATH=values.encoders;
const {chromium}=await import("playwright-core");
const browser=await chromium.launch({executablePath:process.env.BROWSER_PATH??[
  "C:/Program Files/Google/Chrome/Application/chrome.exe","/usr/bin/chromium"].find(existsSync)});
const shots=values.shots??".qa/phase2d-visual";
const url=values.url??"http://127.0.0.1:5173";
mkdirSync(shots,{recursive:true});
const viewport={width:1440,height:900};
const page=await browser.newPage({viewport,reducedMotion:"no-preference",
  ...(values.encoders?{recordVideo:{dir:".qa/video",size:{width:1152,height:720}}}:{})});
const button=name=>page.getByRole("button",{name,exact:true});
const hold=(ms=650)=>page.waitForTimeout(ms);
try{
  await page.goto(url);
  await page.waitForFunction(()=>document.querySelector("video")?.currentTime>.35,{}, {timeout:18000});
  const media=await page.locator("video").evaluate(video=>({width:video.videoWidth,height:video.videoHeight,duration:video.duration}));
  if(media.width!==1920||media.height!==1080||Math.abs(media.duration-12)>.2)throw Error(JSON.stringify(media));
  await page.screenshot({path:`${shots}/01-home.png`});
  await button("Pause demo").click();
  await page.screenshot({path:`${shots}/02-home-full.png`,fullPage:true});
  await button("Play demo").click();
  await hold(2200);
  await page.getByRole("link",{name:"Explore datasets"}).click();
  await page.locator("#dataset-hln .catalog-preview img").evaluate(img=>img.decode());
  await page.locator("#dataset-hln").hover();
  await hold(850);
  await page.locator("#dataset-spleen").hover();
  await hold(750);
  await page.locator("#dataset-spleen a").first().click();
  await page.locator(".workbench canvas").waitFor();
  await hold();
  await button("Dark theme").click();
  await hold(700);
  await page.getByRole("combobox",{name:"Color scale",exact:true}).selectOption("Plasma");
  await hold(700);
  await button("Focus mode").click();
  await hold(1100);
  await button("Exit focus mode").click();
  await button("Graph Lab").click();
  await page.getByRole("combobox",{name:"Graph display",exact:true}).selectOption("network");
  await page.locator(".scientific-chart .chart-mark").nth(1).waitFor();
  await hold(1250);
  await page.emulateMedia({reducedMotion:"reduce"});
  await page.getByRole("link",{name:"Home",exact:true}).click();
  await page.waitForFunction(()=>document.querySelector("video")?.paused);
  console.log(JSON.stringify({media, reducedMotion:true}));
}finally{
  const video=page.video();await page.close();
  if(video)await video.saveAs(`${shots}/visual-workflow.webm`);
  await browser.close();
}
