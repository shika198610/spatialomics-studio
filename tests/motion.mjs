import assert from "node:assert/strict";
import { existsSync, mkdirSync, readFileSync } from "node:fs";
import { chromium } from "playwright-core";

const url = process.env.STUDIO_URL || "http://127.0.0.1:5173";
const executablePath = process.env.BROWSER_PATH || [
  "C:/Program Files/Google/Chrome/Application/chrome.exe",
  "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
  "/usr/bin/chromium",
].find(existsSync);
const viewport = { width: 1440, height: 900 };
const slice = JSON.parse(readFileSync("public/data/hln.json", "utf8"));
const recording = process.env.STUDIO_RECORD === "1";
const browser = await chromium.launch({ executablePath });
const page = await browser.newPage({
  viewport,
  reducedMotion: "no-preference",
});
const errors = [];
page.on("pageerror", error => errors.push(error.message));
page.on("console", message => { if (message.type() === "error") errors.push(message.text()); });
const button = name => page.getByRole("button", { name, exact: true });
const nav = name => page.getByRole("navigation").getByRole("link", { name, exact: true });

// Sample actual interpolated values on animation frames around real browser input.
async function frames(selector, property, action, pseudo = null) {
  await page.evaluate(({ selector, property, pseudo }) => {
    const frames = [];
    window.motionFrames = frames;
    window.motionDone = false;
    function sample() {
      if (window.motionDone) return;
      const node = document.querySelector(selector);
      if (node) {
        const style = getComputedStyle(node, pseudo);
        frames.push(property === "x" ? node.getBoundingClientRect().x
          : property === "width" ? node.getBoundingClientRect().width
          : property === "scale" ? new DOMMatrixReadOnly(style.transform).a
          : Number(style.getPropertyValue(property)));
      }
      requestAnimationFrame(sample);
    }
    sample();
  }, { selector, property, pseudo });
  await action();
  return await page.evaluate(() => new Promise(resolve => {
    setTimeout(() => { window.motionDone = true; resolve(window.motionFrames); }, 360);
  }));
}

function interpolates(values, from, to, label) {
  const low = Math.min(from, to), high = Math.max(from, to);
  const tolerance = (high - low) * .04;
  assert.ok(values.some(v => v > low + tolerance && v < high - tolerance),
    label + " has no interpolated frame: " + values);
  assert.ok(Math.abs(values.at(-1) - to) <= tolerance,
    label + " did not reach its destination: " + values.at(-1));
}

async function openWorkspace() {
  await nav("Workspace").click();
  await page.locator(".workbench canvas").waitFor();
  await page.locator(".route-content").evaluate(el => Promise.all(el.getAnimations().map(a => a.finished)));
}

try {
  await page.goto(url);
  await button("Pause demo").click();
  await page.locator(".route-content").evaluate(el => Promise.all(
    el.getAnimations({subtree:true}).map(a => a.finished),
  ));
  const launch = page.getByRole("link", { name: "Launch workspace", exact: true });
  await launch.hover();
  await page.waitForFunction(() => getComputedStyle(document.querySelector(".hero .primary")).backgroundColor === "rgb(29, 78, 216)");

  const datasetLink = nav("Datasets");
  const launchBox = await launch.boundingBox();
  const press = await frames(".hero .primary", "scale",
    () => page.mouse.move(launchBox.x + 30, launchBox.y + 15).then(() => page.mouse.down()));
  interpolates(press, 1, .975, "Primary button press");
  await page.mouse.move(1, 1);
  await page.mouse.up();

  const hover = await frames('nav a[href="#/datasets"]', "opacity", () => datasetLink.hover(), "::before");
  interpolates(hover, 0, 1, "Navigation hover");
  const line = page.locator(".nav-indicator");
  const startX = (await line.boundingBox()).x;
  const endX = (await datasetLink.boundingBox()).x;
  const slide = await frames(".nav-indicator", "x", () => datasetLink.click());
  interpolates(slide, startX, endX, "Navigation indicator");
  const route = await frames(".route-content", "opacity", () => nav("Methods").click());
  interpolates(route, .82, 1, "Page entry");

  await page.keyboard.press("Tab");
  await page.keyboard.press("Shift+Tab");
  assert.equal(await page.evaluate(() => document.activeElement?.matches(":focus-visible")), true);

  await openWorkspace();
  const canvas = page.locator(".workbench canvas");
  const chooser = button("Choose feature");
  const popover = ".picker-pop";
  interpolates(await frames(popover, "opacity", () => chooser.click()), 0, 1, "Feature menu entry");
  assert.equal(await page.getByRole("textbox", {name:"Search features"}).evaluate(el => document.activeElement === el), true);
  interpolates(await frames(popover, "opacity", () => page.keyboard.press("Escape")), 1, 0, "Feature menu exit");
  assert.equal(await chooser.evaluate(el => document.activeElement === el), true);

  const picker = page.getByRole("combobox", { name: "Dataset", exact: true });
  if (await page.evaluate(() => CSS.supports("appearance", "base-select"))) {
    interpolates(await frames(".dataset-switch", "opacity", () => picker.click(), "::picker(select)"),
      0, 1, "Dataset menu entry");
    interpolates(await frames(".dataset-switch", "opacity", () => page.keyboard.press("Escape"), "::picker(select)"),
      1, 0, "Dataset menu exit");
  }

  const layout=page.getByRole("combobox",{name:"Chart view",exact:true});
  await layout.selectOption("multi");
  assert.equal(await canvas.count(),2);
  await layout.selectOption("spatial");
  const segmentStart=(await page.locator(".inspector .segment-indicator").boundingBox()).x;
  const proteinX=(await button("Protein").boundingBox()).x;
  const segment=await frames(".inspector .segment-indicator","x",()=>button("Protein").click());
  interpolates(segment,segmentStart,proteinX,"Modality selection");
  await button("RNA").click();
  const mode = await frames(".plot-panel", "opacity", () => button("Protein").click());
  interpolates(mode, .72, 1, "Protein view entry");
  await button("RNA").click();

  const box = await canvas.boundingBox();
  const xs = slice.spots.map(s => s[1]), ys = slice.spots.map(s => s[2]);
  const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
  const k = Math.min(.85 * box.width / (x1-x0+slice.spacing), .88 * box.height / (y1-y0+slice.spacing));
  const [, x, y] = slice.spots[0];
  const pointer = [box.x+box.width/2+(x-(x0+x1)/2)*k, box.y+box.height/2+(y-(y0+y1)/2)*k];
  interpolates(await frames(".tooltip", "opacity", () => page.mouse.move(...pointer)), 0, 1, "Tooltip entry");
  interpolates(await frames(".tooltip", "opacity", () => page.mouse.move(1, 1)), 1, 0, "Tooltip exit");

  const rail = page.locator(".rail"), inspector = page.locator(".inspector-frame");
  const railWidth = (await rail.boundingBox()).width;
  const inspectorWidth = (await inspector.boundingBox()).width;
  interpolates(await frames(".rail", "width", () => button("Toggle navigation").click()),
    railWidth, 49, "Left panel collapse");
  interpolates(await frames(".rail", "width", () => button("Toggle navigation").click()),
    49, railWidth, "Left panel expansion");
  interpolates(await frames(".inspector-frame", "width", () => button("Toggle inspector").click()),
    inspectorWidth, 0, "Inspector collapse");
  assert.equal(await inspector.evaluate(el => el.inert), true);
  interpolates(await frames(".inspector-frame", "width", () => button("Toggle inspector").click()),
    0, inspectorWidth, "Inspector expansion");
  assert.equal(await inspector.evaluate(el => el.inert), false);

  await picker.selectOption("thymus");
  await page.waitForURL("**/#/workspace/thymus");
  await page.waitForFunction(() => document.querySelector("canvas")?.dataset.feature === "Cd3d");
  await page.emulateMedia({ reducedMotion: "reduce" });
  await nav("Home").click();
  assert.equal(await page.locator(".route-content").evaluate(el => el.getAnimations().length), 0);
  assert.equal(await line.evaluate(el => getComputedStyle(el).transitionDuration), "0s");
  assert.equal(await page.locator("video").evaluate(el => el.paused), true);
  assert.deepEqual(errors, []);
  console.log("PASS: interpolated navigation, route, hover and press, segments, native and feature menus, tooltip, both panels, dataset/modality and reduced motion.");
} catch (error) {
  await browser.close();
  throw error;
} finally {
  await page.close();
  if (!recording) await browser.close();
}

if (recording) {
  try {
    const demo = await browser.newPage({ viewport, recordVideo: { dir: ".qa/video", size: viewport } });
    const video = demo.video();
    const hold = ms => demo.waitForTimeout(ms);
    const link = name => demo.getByRole("navigation").getByRole("link", {name,exact:true});
    const control = name => demo.getByRole("button", {name,exact:true});
    await demo.goto(url);
    await hold(800);
    await link("Methods").hover();
    await hold(500);
    await link("Datasets").hover();
    await hold(500);
    await link("Datasets").click();
    await demo.locator(".dataset-card img").first().waitFor();
    await hold(1050);
    await link("Home").click();
    await hold(650);
    const launch = demo.getByRole("link", {name:"Launch workspace", exact:true});
    await launch.hover();
    await hold(450);
    const box = await launch.boundingBox();
    await demo.mouse.move(box.x+30,box.y+16);
    await demo.mouse.down();
    await hold(300);
    await demo.mouse.up();
    await demo.locator(".workbench canvas").waitFor();
    await hold(1000);
    const selector = demo.getByRole("combobox", {name:"Dataset", exact:true});
    await selector.click();
    await hold(850);
    await demo.keyboard.press("ArrowDown");
    await demo.keyboard.press("Enter");
    await demo.waitForURL("**/#/workspace/spleen");
    await hold(1150);
    await demo.getByRole("combobox",{name:"Chart view",exact:true}).selectOption("multi");
    await hold(850);
    await control("Protein").click();
    await hold(650);
    await control("Choose feature").click();
    await hold(600);
    await demo.keyboard.press("Escape");
    await hold(480);
    for (const name of ["Toggle navigation", "Toggle inspector"]) {
      await control(name).hover();
      await hold(350);
      await control(name).click();
      await hold(950);
      await control(name).click();
      await hold(650);
    }
    await link("Methods").click();
    await hold(750);
    await demo.close();
    mkdirSync("docs/screenshots/phase2a1", {recursive:true});
    await video.saveAs("docs/screenshots/phase2a1/micro-interactions.webm");
    console.log("Recorded docs/screenshots/phase2a1/micro-interactions.webm");
  } finally {
    await browser.close();
  }
}
