import {readFileSync,existsSync,renameSync,writeFileSync} from "node:fs";
import {spawn} from "node:child_process";
import {once} from "node:events";
import {parseArgs} from "node:util";
import {chromium} from "playwright-core";

const {values}=parseArgs({options:{url:{type:"string"},fps:{type:"string"},ffmpeg:{type:"string"}}});
const url=values.url??"http://127.0.0.1:5173";
const fps=Number(values.fps??30);
const seconds=12;
const chromiumPath=process.env.BROWSER_PATH??["C:/Program Files/Google/Chrome/Application/chrome.exe","/usr/bin/chromium"].find(existsSync);
const browser=await chromium.launch({executablePath:chromiumPath});
let encoder;
try{
  const page=await browser.newPage({viewport:{width:1920,height:1110},reducedMotion:"reduce",deviceScaleFactor:1});
  await page.addInitScript(()=>{
    const enable=()=>{document.documentElement.dataset.studioCapture="hero";};
    if(document.documentElement) enable();else document.addEventListener("DOMContentLoaded",enable,{once:true});
  });
  await page.goto(url+"/#/workspace/spleen");
  await page.locator(".workbench canvas").waitFor();
  await page.getByRole("button",{name:"Focus mode",exact:true}).click();
  await page.evaluate(()=>document.fonts.ready);
  const outline=await page.locator(".workgrid .canvas-column").boundingBox();
  if(!outline)throw Error("Workspace canvas has no bounds.");
  const clip={x:Math.ceil(outline.x),y:Math.ceil(outline.y),width:Math.floor(outline.width),height:Math.floor(outline.height)};
  const data=JSON.parse(readFileSync("public/data/spleen.json","utf8"));
  const x=data.spots.map(spot=>spot[1]),y=data.spots.map(spot=>spot[2]);
  const cx=(Math.min(...x)+Math.max(...x))/2,cy=(Math.min(...y)+Math.max(...y))/2;
  const expression=data.features.RNA[data.default.RNA];
  const row=expression.reduce((best,value,index)=>{
    const score=(i,v)=>Math.log1p(v)-.022*Math.hypot(x[i]-cx+3,y[i]-cy-7);
    return score(index,value)>score(best,expression[best])?index:best;
  },0);
  console.log("Recording the visible workspace:",clip);
  const movie="public/media/workspace-demo.tmp.webm";
  encoder=spawn(values.ffmpeg??"ffmpeg",["-hide_banner","-loglevel","error","-y","-f","image2pipe","-framerate",String(fps),
    "-vcodec","mjpeg","-i","pipe:0","-vf","scale=1920:1080:force_original_aspect_ratio=decrease,pad=1920:1080:(ow-iw)/2:(oh-ih)/2:0xf7f7f8",
    "-c:v","libvpx","-pix_fmt","yuv420p","-crf","24","-b:v","0","-deadline","good","-cpu-used","4","-g",String(fps),movie],
    {stdio:["pipe","ignore","inherit"]});
  const complete=once(encoder,"close");
  let initial;
  const easing=x=>{const p=Math.min(1,Math.max(0,x));return p*p*p*(p*(p*6-15)+10);};
  for(let frame=0;frame<seconds*fps;frame++){
    const time=frame/fps, blend=easing((time-1.15)/3.3)*(1-easing((time-7.25)/3.55));
    const view={k:Math.exp(Math.log(2.35)*blend),x:(x[row]-cx)*.8*blend,y:(y[row]-cy)*.8*blend};
    await page.evaluate(({view,selected})=>{
      window.dispatchEvent(new CustomEvent("studio:camera",{detail:{view,selected}}));
    },{view,selected:time>=4.55&&time<=7.55?row:null});
    if(frame===fps*4)await page.waitForFunction(()=>Number(document.querySelector("canvas")?.dataset.zoom)>2);
    const image=await page.screenshot({type:"jpeg",quality:91,clip});
    if(frame===0)initial=image;
    if(!encoder.stdin.write(image)) await once(encoder.stdin,"drain");
    if(frame%fps===0)console.log("Rendered second",time);
  }
  encoder.stdin.end();
  const [code]=await complete;
  if(code!==0)throw Error("FFmpeg did not encode the video.");
  const poster=await page.evaluate(async encoded=>{
    const image=new Image();image.src="data:image/jpeg;base64,"+encoded;await image.decode();
    const canvas=document.createElement("canvas");canvas.width=1200;canvas.height=675;
    const ctx=canvas.getContext("2d");ctx.fillStyle="#f7f7f8";ctx.fillRect(0,0,1200,675);
    const scale=Math.min(1200/image.width,675/image.height),w=image.width*scale,h=image.height*scale;
    ctx.drawImage(image,(1200-w)/2,(675-h)/2,w,h);
    return canvas.toDataURL("image/webp",.88).split(",")[1];
  },initial.toString("base64"));
  renameSync(movie,"public/media/workspace-demo.webm");
  writeFileSync("public/media/workspace-poster.webp",Buffer.from(poster,"base64"));
  console.log(`Recorded ${seconds*fps} deterministic frames at ${fps} fps; selected position ${data.spots[row][0]} from measured spleen expression.`);
}finally{if(encoder?.exitCode===null)encoder.kill();await browser.close();}
