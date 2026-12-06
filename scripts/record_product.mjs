import {chromium} from "playwright-core";
import {existsSync, mkdirSync, readFileSync, writeFileSync} from "node:fs";
import {execFileSync} from "node:child_process";

const url=process.env.STUDIO_URL || "http://127.0.0.1:5173";
const executablePath=process.env.BROWSER_PATH || [
  "C:/Program Files/Google/Chrome/Application/chrome.exe", "/usr/bin/chromium",
].find(existsSync);
const ffmpeg=process.env.STUDIO_FFMPEG || "ffmpeg";
const viewport={width:2560,height:1440};
const output="public/media";
mkdirSync(output,{recursive:true});
const browser=await chromium.launch({executablePath});
try {
  const page=await browser.newPage({
    viewport, reducedMotion:"reduce", recordVideo:{dir:".qa/video",size:viewport},
  });
  const video=page.video();
  await page.goto(url+"/#/workspace/spleen");
  const canvas=page.locator("canvas");
  await canvas.waitFor();
  const box=await canvas.boundingBox();
  const panel=await page.locator(".plot-panel").boundingBox();
  const d=JSON.parse(readFileSync("public/data/spleen.json","utf8"));
  const xs=d.spots.map(s=>s[1]), ys=d.spots.map(s=>s[2]);
  const cx=(Math.min(...xs)+Math.max(...xs))/2, cy=(Math.min(...ys)+Math.max(...ys))/2;
  const scale=Math.min(.85*box.width/(Math.max(...xs)-Math.min(...xs)+d.spacing),
                       .88*box.height/(Math.max(...ys)-Math.min(...ys)+d.spacing));
  const candidates=d.spots.map((s,i)=>({s,level:d.features.RNA[d.default.RNA][i]}))
    .filter(({s})=>Math.abs(s[1]-cx)<21 && Math.abs(s[2]-cy)<13)
    .sort((a,b)=>b.level-a.level);
  const [,x,y]=candidates[0].s;
  const targetX=box.x+box.width/2+(x-cx)*scale, targetY=box.y+box.height/2+(y-cy)*scale;
  const wheel=async (total)=>{
    // A sequence of real browser wheel events uses the workspace's own camera.
    const ease=n=>n*n*(3-2*n);
    for(let i=1;i<=40;i++){
      await page.mouse.wheel(0,total*(ease(i/40)-ease((i-1)/40)));
      await page.waitForTimeout(41);
    }
  };
  await page.waitForTimeout(1400);
  await page.mouse.move(targetX,targetY);
  await wheel(-690);
  await page.mouse.click(targetX,targetY);
  await page.mouse.move(targetX+28,targetY+20,{steps:6});
  await page.getByRole("button",{name:"Clear selection"}).waitFor();
  await page.waitForTimeout(2000);
  await page.getByRole("button",{name:"Clear selection"}).click();
  await page.mouse.move(targetX,targetY);
  await wheel(690);
  await page.mouse.move(1,1);
  await page.waitForTimeout(1500);
  await page.close();
  await video.saveAs(".qa/product-raw.webm");
  // Capture only the real plot and its labels, with no browser chrome.
  const even=n=>Math.floor(n/2)*2;
  const crop=[panel.width,panel.height,panel.x,panel.y].map(even).join(":");
  const dest=output+"/workspace-demo.webm";
  execFileSync(ffmpeg,["-y","-hide_banner","-loglevel","error","-ss","0.65","-i",".qa/product-raw.webm","-t","10.6",
    "-vf","crop="+crop+",scale=1920:1080:force_original_aspect_ratio=decrease:force_divisible_by=2,pad=1920:1080:(ow-iw)/2:(oh-ih)/2:color=0xf7f7f8",
    "-an","-c:v","libvpx","-b:v","2200k","-crf","13","-deadline","good","-cpu-used","4",dest],{stdio:"inherit"});
  const frame=".qa/workspace-poster.png";
  execFileSync(ffmpeg,["-y","-hide_banner","-loglevel","error","-ss","0.35","-i",dest,"-frames:v","1",
    "-vf","scale=1280:720",frame],{stdio:"inherit"});
  const encoder=await browser.newPage();
  const webp=await encoder.evaluate(async (png)=>{
    const image=new Image();
    image.src="data:image/png;base64,"+png;
    await image.decode();
    const canvas=document.createElement("canvas");
    canvas.width=image.width;
    canvas.height=image.height;
    canvas.getContext("2d").drawImage(image,0,0);
    return canvas.toDataURL("image/webp",.89).split(",")[1];
  },readFileSync(frame).toString("base64"));
  writeFileSync(output+"/workspace-poster.webp",Buffer.from(webp,"base64"));
}finally{await browser.close();}

