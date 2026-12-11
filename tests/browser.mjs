import { chromium } from "playwright-core";
import assert from "node:assert/strict";
import { existsSync, readFileSync, mkdirSync } from "node:fs";

const [, , cliUrl, cliScreenshots] = process.argv;
const url = cliUrl || process.env.STUDIO_URL || "http://127.0.0.1:5173";
const dataset = JSON.parse(readFileSync("public/data/hln.json", "utf8"));
const executablePath =
  process.env.BROWSER_PATH ||
  [
    "C:/Program Files/Google/Chrome/Application/chrome.exe",
    "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
    "/usr/bin/google-chrome",
    "/usr/bin/chromium",
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  ].find(existsSync);
const browser = await chromium.launch({ executablePath, headless: true });
console.log("Browser", browser.version());
const page = await browser.newPage({
  viewport: { width: 1440, height: 900 },
  deviceScaleFactor: 1,
  reducedMotion: "reduce",
});
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));
page.on("console", (m) => {
  if (m.type() === "error") errors.push(m.text());
});
const btn = (n) => page.getByRole("button", { name: n, exact: true });
const nav = (n) =>
  page
    .getByRole("navigation")
    .getByRole("link", { name: n, exact: true })
    .click();
const plots = page.locator(".workbench:visible canvas:visible");
const canvas = plots.first();
const shots = cliScreenshots || process.env.STUDIO_SCREENSHOTS || "docs/screenshots/phase2a";
mkdirSync(shots, { recursive: true });
async function shot(name, fullPage = false) {
  await page.mouse.move(1, 1);
  await page.screenshot({
    path: shots + "/" + name + ".png",
    fullPage,
    animations: "disabled",
  });
}
async function pick(name) {
  await btn("Choose feature").click();
  await page.getByRole("textbox", { name: "Search features" }).fill(name);
  await btn(name).click();
}
async function checkOverflow() {
  assert.ok(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth + 1,
    ),
    "Unexpected horizontal overflow",
  );
}
try {
  await page.goto(url);
  const video = page.locator("video");
  await video.waitFor();
  assert.equal(await page.locator("html").getAttribute("lang"), "en");
  assert.equal(await video.evaluate(v=>v.paused),true);
  assert.equal(await page.locator(".demo-frame img").isVisible(),true);
  await shot("01-home-en");
  await shot("02-home-full", true);
  await nav("Datasets");
  await page.locator(".dataset-card img").nth(2).waitFor();
  assert.ok(await page.locator(".dataset-card img").count()>=3);
  for (const id of ["hln","spleen","thymus"]) {
    const link=page.locator("#dataset-"+id).getByRole("link",{name:"Open in workspace"});
    assert.equal(await link.getAttribute("href"),"#/workspace/"+id);
  }
  await shot("03-datasets");
  await page.locator("#dataset-hln").getByRole("link", { name: "Open in workspace" }).click();
  await page.getByRole("heading", { name: "Spatial expression" }).waitFor();
  await shot("04-workspace");
  await btn("Choose feature").click();
  await page
    .getByRole("textbox", { name: "Search features" })
    .fill("not-a-feature");
  await page.getByText("No matching features").waitFor();
  await page.keyboard.press("Escape");
  await pick("CD74");
  assert.equal(await canvas.getAttribute("data-feature"), "CD74");
  // Compute the expected screen position independently for one real barcode.
  const box = await canvas.boundingBox(),
    xs = dataset.spots.map((s) => s[1]),
    ys = dataset.spots.map((s) => s[2]);
  const minX = Math.min(...xs),
    maxX = Math.max(...xs),
    minY = Math.min(...ys),
    maxY = Math.max(...ys);
  const scale = Math.min(
    (0.85 * box.width) / (maxX - minX + dataset.spacing),
    (0.88 * box.height) / (maxY - minY + dataset.spacing),
  );
  const [barcode, x, y] = dataset.spots[0];
  const atX = box.x + box.width / 2 + (x - (minX + maxX) / 2) * scale,
    atY = box.y + box.height / 2 + (y - (minY + maxY) / 2) * scale;
  await page.mouse.move(atX, atY);
  await page.getByRole("status").filter({ hasText: barcode }).waitFor();
  await page.mouse.click(atX, atY);
  const details = page.locator(".workbench:visible .spot-details");
  assert.ok((await details.innerText()).includes(barcode));
  assert.equal(
    await details.locator(".property b").last().innerText(),
    String(dataset.features.RNA.CD74[0]),
  );
  await page.mouse.wheel(0, -160);
  await page.waitForFunction(
    () => Number(document.querySelector("canvas").dataset.zoom) > 1,
  );
  const beforeDrag = await canvas.getAttribute("data-pan");
  await page.mouse.down();
  await page.mouse.move(atX + 28, atY + 15, { steps: 4 });
  await page.mouse.up();
  const pan = await canvas.getAttribute("data-pan");
  assert.notEqual(pan, beforeDrag);
  await btn("Reset view").click();
  assert.equal(await canvas.getAttribute("data-pan"), "0,0");
  assert.equal(await canvas.getAttribute("data-zoom"), "1");
  await page.getByText("Display settings",{exact:true}).click();
  await page.locator("#point-size").focus();
  await page.keyboard.press("ArrowRight");
  assert.equal(await page.getByRole("spinbutton",{name:"Point size"}).inputValue(), "1.1");
  await page.getByText("Display settings",{exact:true}).click();
  await shot("10-hln-rna");
  await btn("Protein").click();
  await pick("CD163");
  assert.equal(
    await details.locator(".property b").last().innerText(),
    String(dataset.features.Protein.CD163[0]),
  );
  await page.locator("#color-transform").selectOption("log");
  assert.match(await page.locator(".plot-footer").innerText(),/ln\(1\+X\)/);
  await page.locator("#color-transform").selectOption("linear");
  await shot("11-hln-protein");
  await page.getByRole("combobox",{name:"Chart view",exact:true}).selectOption("multi");
  assert.equal(await page.locator("canvas").count(), 2);
  await btn("Zoom in").click();
  assert.deepEqual(
    await page
      .locator("canvas")
      .evaluateAll((cs) => cs.map((c) => c.dataset.zoom)),
    ["1.25", "1.25"],
  );
  await btn("Reset view").click();
  await shot("12-hln-multiview");
  for (const label of ["Toggle navigation", "Toggle inspector"]) {
    await btn(label).click();
    assert.equal(await btn(label).getAttribute("aria-expanded"), "false");
    await btn(label).click();
    assert.equal(await btn(label).getAttribute("aria-expanded"), "true");
  }
  await btn("切换到中文").click();
  assert.equal(await page.locator("html").getAttribute("lang"), "zh-CN");
  assert.ok((await details.innerText()).includes(barcode));
  await page.getByText("显示设置",{exact:true}).click();
  assert.equal(await page.getByRole("spinbutton",{name:"点大小"}).inputValue(), "1.1");
  await page.getByText("显示设置",{exact:true}).click();
  assert.deepEqual(
    await page
      .locator("canvas")
      .evaluateAll((cs) => cs.map((c) => c.dataset.feature)),
    ["CD74", "CD163"],
  );
  await shot("13-workspace-zh");
  await btn("Switch to English").click();
  const selector=page.getByRole("combobox",{name:"Dataset",exact:true});
  for(const id of ["spleen","thymus"]){
    const newSlice=JSON.parse(readFileSync("public/data/"+id+".json","utf8"));
    await selector.selectOption(id);
    await page.waitForURL("**/#/workspace/"+id);
    await page.waitForFunction(name=>[...document.querySelectorAll('.workbench canvas')]
      .some(plot=>plot.getClientRects().length&&plot.dataset.feature===name),newSlice.default.RNA);
    assert.equal(await plots.count(),1);
    assert.equal(await canvas.getAttribute("data-zoom"),"1");
    assert.equal(await details.locator("strong").count(),0);
    const displaySettings=page.locator(".workbench:visible").getByText("Display settings",{exact:true});
    await displaySettings.click();
    assert.equal(await page.getByRole("spinbutton",{name:"Point size"}).inputValue(),"1");
    await displaySettings.click();
    await page.getByRole("combobox",{name:"Chart view",exact:true}).selectOption("multi");
    await shot(id==="spleen" ? "07-spleen-dual" : "08-thymus-dual");
    await page.getByRole("combobox",{name:"Chart view",exact:true}).selectOption("spatial");
    await shot(id==="spleen" ? "05-spleen" : "06-thymus");
    await btn("Protein").click();
    const features=Object.keys(newSlice.features.Protein);
    const feature=features.find(n=>!features.some(other=>n!==other && other.includes(n)));
    await pick(feature);
    assert.equal(await canvas.getAttribute("data-feature"),feature);
    const b=await canvas.boundingBox(), xvals=newSlice.spots.map(s=>s[1]), yvals=newSlice.spots.map(s=>s[2]);
    const x0=Math.min(...xvals), x1=Math.max(...xvals), y0=Math.min(...yvals), y1=Math.max(...yvals);
    const k=Math.min(.85*b.width/(x1-x0+newSlice.spacing),.88*b.height/(y1-y0+newSlice.spacing));
    const [id0,x0spot,y0spot]=newSlice.spots[0];
    await page.mouse.click(b.x+b.width/2+(x0spot-(x0+x1)/2)*k,b.y+b.height/2+(y0spot-(y0+y1)/2)*k);
    assert.equal(await details.locator("strong").innerText(),id0);
    assert.equal(await details.locator(".property b").last().innerText(),String(newSlice.features.Protein[feature][0]));
    await page.getByRole("combobox",{name:"Chart view",exact:true}).selectOption("multi");
    await btn("Zoom in").click();
    assert.deepEqual(await plots.evaluateAll(cs=>cs.map(c=>c.dataset.zoom)),["1.25","1.25"]);
  }
  await selector.selectOption("hln");
  await page.waitForURL("**/#/workspace/hln");
  assert.equal(await canvas.getAttribute("data-feature"),"CD74");
  await btn("切换到中文").click();
  await page.reload();
  await btn("Switch to English").click();
  await page.goto(new URL("#/methods",url.endsWith("/")?url:url+"/").toString());
  await page.getByRole("heading", { name: "Methods & workflow" }).waitFor();
  await shot("09-methods", true);
  for (const [width, height] of [
    [1920, 1080],
    [1366, 768],
    [390, 844],
  ]) {
    await page.setViewportSize({ width, height });
    for (const p of ["Home", "Datasets", "Learn", "Workspace"]) {
      await nav(p);
      await page.getByRole("navigation").getByRole("link",{name:p,exact:true})
        .and(page.locator('[aria-current="page"]')).waitFor();
      if (p === "Workspace") await canvas.waitFor();
      if (p === "Datasets") await page.locator(".dataset-card img").first().waitFor();
      await checkOverflow();
    }
  }
  assert.deepEqual(errors, []);
  console.log(
    "PASS: navigation, data, feature search/selection, hover, source values, wheel, drag, reset, point size, paired zoom, panels, language, persisted locale, responsive widths, browser errors.",
  );
  // Test real playback separately with motion enabled.
  await page.setViewportSize({width:1440,height:900});
  await page.emulateMedia({reducedMotion:"no-preference"});
  await nav("Home");
  await btn("Pause demo").waitFor();
  await page.waitForFunction(()=>document.querySelector("video").currentTime>.2);
  assert.equal(await video.evaluate(v=>v.muted && v.loop && v.playsInline),true);
  await video.evaluate(v=>v.currentTime=v.duration-.18);
  await page.waitForFunction(()=>document.querySelector("video").currentTime<2);
  await btn("Pause demo").click();
  assert.equal(await video.evaluate(v=>v.paused),true);
  await btn("Play demo").click();
  await btn("Pause demo").waitFor();
  await page.locator("footer").scrollIntoViewIfNeeded();
  await btn("Play demo").waitFor();
  assert.equal(await video.evaluate(v=>v.paused),true);
  await page.addInitScript(()=>{
    HTMLMediaElement.prototype.play=()=>{
      document.documentElement.dataset.blockedAutoplay="true";
      return Promise.reject(new DOMException("Blocked","NotAllowedError"));
    };
  });
  await page.evaluate(()=>window.scrollTo(0,0));
  await page.reload();
  await page.evaluate(()=>window.scrollTo(0,0));
  await page.waitForFunction(()=>document.documentElement.dataset.blockedAutoplay==="true");
  await btn("Play demo").waitFor();
  assert.equal(await video.evaluate(v=>v.paused),true);
  await page.waitForFunction(()=>document.querySelector(".demo-frame img")?.naturalWidth>0);
  await page.getByRole("link",{name:"Launch workspace"}).waitFor();
  // Inject a delayed invalid dataset response on a fresh navigation.
  await page.goto(url+"/#/workspace/thymus");
  // A structurally empty response must show a recoverable state.
  await page.route("**/data/thymus.json", async (route) => {
    await page.waitForTimeout(550);
    await route.fulfill({ json: { schema: 1, spots: [] } });
  });
  await page.reload();
  await page.getByText("Loading tissue section…").waitFor();
  await btn("Retry").waitFor();
  await page.unroute("**/data/thymus.json");
  await btn("Retry").click();
  await canvas.waitFor();
  await page.route("**/media/workspace-demo.webm",route=>route.fulfill({
    contentType:"video/webm",body:"invalid media",
  }));
  await page.goto(url);
  await page.locator("video").evaluate(v=>{v.preload="auto";v.load();});
  await page.waitForFunction(()=>!!document.querySelector("video").error);
  await page.waitForFunction(()=>document.querySelector(".demo-frame img")?.naturalWidth>0);
  assert.equal(await btn("Play demo").count(),0);
  assert.deepEqual(errors, []);
  console.log("PASS: all three v0.3 slices, source spot details, shared layouts, looping/pause/offscreen video, reduced motion, autoplay fallback, loading and retry.");
  if (process.env.STUDIO_RECORD === "1") {
    const viewport = { width: 1440, height: 900 };
    const demo = await browser.newPage({
      viewport, recordVideo: { dir: ".qa/video", size: viewport },
    });
    const video = demo.video();
    const hold = () => demo.waitForTimeout(950);
    const action = (name) => demo.getByRole("button", { name, exact: true }).click();
    await demo.goto(url);
    await demo.getByRole("button",{name:"Pause demo"}).waitFor();
    await hold();
    await demo.getByRole("link", { name: "Explore datasets" }).click();
    await hold();
    await demo.locator("#dataset-hln").getByRole("link", { name: "Open in workspace" }).click();
    await demo.getByRole("combobox",{name:"Dataset",exact:true}).selectOption("spleen");
    await demo.waitForURL("**/#/workspace/spleen");
    await hold();
    await action("Choose feature");
    await demo.getByRole("textbox", { name: "Search features" }).pressSequentially("Cd74", { delay: 160 });
    await hold();
    await action("Cd74");
    await hold();
    const plot=await demo.locator("canvas").boundingBox();
    const atX=plot.x+plot.width*.45,atY=plot.y+plot.height*.5;
    await demo.mouse.click(atX, atY);
    await hold();
    await demo.mouse.wheel(0,-280);
    await hold();
    await demo.mouse.down();
    await demo.mouse.move(atX+65,atY-45,{steps:12});
    await demo.mouse.up();
    await hold();
    await action("Reset view");
    await action("Protein");
    await hold();
    await demo.getByRole("combobox",{name:"Chart view",exact:true}).selectOption("multi");
    await hold();
    await action("切换到中文");
    await hold();
    await demo.close();
    await video.saveAs(shots+"/site-walkthrough.webm");
    console.log("Recorded site-walkthrough.webm");
  }
} finally {
  await browser.close();
}
