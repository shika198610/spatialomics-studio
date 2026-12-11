import {useEffect,useId,useRef,useState} from "react";
import {Download} from "lucide-react";
import {useText} from "./i18n";
import {saveBlob} from "./exportFiles";
import {TaskFeedback,useElapsed} from "./TaskFeedback";

export type ExportOptions={width:number;height:number;dpi:number;background:"white"|"transparent"|"dark";title:boolean;legend:boolean;
  axes:boolean;font:number;full:boolean;size:number;opacity:number;format:"svg"|"png"|"pdf"};
export type Figure=(options:ExportOptions)=>string;
const defaults:ExportOptions={width:1600,height:1050,dpi:300,background:"white",title:true,legend:true,axes:true,font:24,full:true,size:1,opacity:100,format:"svg"};
export const xml=(value:unknown)=>String(value).replace(/[&<>"']/g,char=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&apos;"})[char]!);
export const figureInk=(options:ExportOptions)=>options.background==="dark"?"#f4f4f5":"#18181b";
export function figureSvg(options:ExportOptions,contents:string){
  const {width,height,background,font}=options;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" font-family="Inter, Noto Sans SC, Microsoft YaHei, sans-serif" font-size="${font}" fill="${figureInk(options)}">${background!=="transparent"?`<rect width="${width}" height="${height}" fill="${background==="dark"?"#101114":"#fff"}"/>`:""}${contents}</svg>`;
}

function pngDpi(source:ArrayBuffer,dpi:number){
  const bytes=new Uint8Array(21),view=new DataView(bytes.buffer);
  view.setUint32(0,9);bytes.set([112,72,89,115],4);
  const meter=Math.round(dpi/0.0254);
  view.setUint32(8,meter);view.setUint32(12,meter);bytes[16]=1;
  let crc=0xffffffff;
  for(const byte of bytes.subarray(4,17)){
    crc^=byte;
    for(let bit=0;bit<8;bit++) crc=crc&1?(crc>>>1)^0xedb88320:crc>>>1;
  }
  view.setUint32(17,(crc^0xffffffff)>>>0);
  const input=new DataView(source);
  let offset=8;
  const chunks:BlobPart[]=[source.slice(0,8)];
  while(offset<source.byteLength){
    const end=offset+12+input.getUint32(offset),type=input.getUint32(offset+4);
    if(type!==0x70485973) chunks.push(source.slice(offset,end));
    if(type===0x49484452) chunks.push(bytes);
    offset=end;
  }
  return new Blob(chunks,{type:"image/png"});
}

async function rasterize(svg:Blob,options:ExportOptions){
  const {width,height,dpi,format}=options;
  const handle=URL.createObjectURL(svg);
  try{
    const image=new Image();
    image.src=handle;
    await image.decode();
    const canvas=document.createElement("canvas");
    canvas.width=width;canvas.height=height;
    const context=canvas.getContext("2d")!;
    if(format==="pdf"){context.fillStyle="#fff";context.fillRect(0,0,width,height);}
    context.drawImage(image,0,0,width,height);
    const blob=await new Promise<Blob|null>(resolve=>canvas.toBlob(resolve,format==="pdf"?"image/jpeg":"image/png",.98));
    if(!blob) throw Error();
    if(format==="pdf") return rasterPdf(await blob.arrayBuffer(),width,height,dpi);
    return pngDpi(await blob.arrayBuffer(),dpi);
  }finally{URL.revokeObjectURL(handle);}
}

function rasterPdf(jpeg:ArrayBuffer,width:number,height:number,dpi:number){
  const w=(width*72/dpi).toFixed(4),h=(height*72/dpi).toFixed(4);
  const paint=`q ${w} 0 0 ${h} 0 0 cm /Figure Do Q\n`;
  const parts:BlobPart[]=["%PDF-1.4\n"],offsets=[0];
  let offset=9;
  const encoder=new TextEncoder();
  function append(value:string|ArrayBuffer){
    parts.push(value);offset+=typeof value==="string"?encoder.encode(value).byteLength:value.byteLength;
  }
  function object(id:number,body:string,binary?:ArrayBuffer){
    offsets.push(offset);
    append(`${id} 0 obj\n${body}`);
    if(binary){append(binary);append("\nendstream");}
    append("\nendobj\n");
  }
  object(1,"<< /Type /Catalog /Pages 2 0 R >>");
  object(2,"<< /Type /Pages /Kids [3 0 R] /Count 1 >>");
  object(3,`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${w} ${h}] /Resources << /XObject << /Figure 4 0 R >> >> /Contents 5 0 R >>`);
  object(4,`<< /Type /XObject /Subtype /Image /Width ${width} /Height ${height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpeg.byteLength} >>\nstream\n`,jpeg);
  object(5,`<< /Length ${paint.length} >>\nstream\n${paint}endstream`);
  const table=offset;
  append("xref\n0 6\n0000000000 65535 f \n"+offsets.slice(1).map(n=>String(n).padStart(10,"0")+" 00000 n \n").join("")+
    `trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n${table}\n%%EOF\n`);
  return new Blob(parts,{type:"application/pdf"});
}

export function ExportButton({name,figure,children}:{name:string;figure:Figure;children?:React.ReactNode}){
  const t=useText(),heading=useId(),modal=useRef<HTMLDialogElement>(null);
  const [open,setOpen]=useState(false),[options,setOptions]=useState(defaults),[preview,setPreview]=useState(""),[error,setError]=useState(false);
  const [started,setStarted]=useState<number|null>(null);
  const elapsed=useElapsed(started);
  useEffect(()=>{
    if(!open) return;
    const dialog=modal.current!;
    dialog.showModal();
    return ()=>dialog.close();
  },[open]);
  useEffect(()=>{
    if(!open) return;
    const job=window.setTimeout(()=>{
      try{
        const url=URL.createObjectURL(new Blob([figure(options)],{type:"image/svg+xml;charset=utf-8"}));
        setPreview(previous=>{if(previous)URL.revokeObjectURL(previous);return url;});
      }catch{setError(true);}
    },140);
    return ()=>window.clearTimeout(job);
  },[open,options,figure]);
  function close(){if(preview) URL.revokeObjectURL(preview);setPreview("");setOpen(false);}
  async function download(){
    if(started!==null)return;
    setError(false);setStarted(Date.now());
    try{
      const svg=new Blob([figure(options)],{type:"image/svg+xml;charset=utf-8"});
      saveBlob(name+"."+options.format,options.format==="svg"?svg:await rasterize(svg,options));
    }catch{setError(true);}finally{setStarted(null);}
  }
  const label=t("Export figure","导出图表");
  return <>
    <button type="button" className="export-button" data-guide="figure-export" aria-label={label} title={label}
      onClick={()=>{setOpen(true);setError(false);}}><Download size={14}/></button>
    {open&&<dialog ref={modal} className="import-dialog export-dialog" aria-labelledby={heading} onCancel={e=>{e.preventDefault();close();}}>
      <div className="import-head"><h2 id={heading}>{label}</h2><button className="btn secondary" onClick={close}>{t("Close","关闭")}</button></div>
      <div className="export-config">
        <div className="export-preview">{preview&&<img src={preview} alt={t("Publication preview","导出预览")}/>}</div>
        <form className="import-grid" onSubmit={e=>{e.preventDefault();download();}}>
          <label>{t("Format","格式")}<select value={options.format} onChange={e=>setOptions({...options,format:e.target.value as ExportOptions["format"]})}>
            <option value="svg">SVG</option><option value="png">PNG</option><option value="pdf">PDF</option></select></label>
          <label>{t("Background","背景")}<select value={options.background} onChange={e=>setOptions({...options,background:e.target.value as ExportOptions["background"]})}>
            <option value="white">{t("White","白色")}</option><option value="transparent">{t("Transparent","透明")}</option><option value="dark">{t("Dark","深色")}</option></select></label>
          {([["width",t("Width (px)","宽度（像素）"),480,4096],["height",t("Height (px)","高度（像素）"),320,4096],
            ["dpi","DPI",72,1200],["font",t("Font size","字号"),10,64],["size",t("Point scale","散点缩放"),.25,3],
            ["opacity",t("Point opacity (%)","散点透明度（%）"),10,100]] as const).map(([key,title,min,max])=>
            <label key={key}>{title}<input type="number" step={key==="size"?.05:1} min={min} max={max} defaultValue={options[key]}
              onBlur={e=>setOptions(current=>({...current,[key]:Math.min(max,Math.max(min,Number(e.target.value)||defaults[key]))}))}/></label>)}
          {([["title",t("Title","标题")],["legend",t("Legend","图例")],["axes",t("Axes","坐标轴")],
            ["full",t("Full extent","完整视野")]] as const).map(([key,title])=><label className="analysis-check" key={key}>
              <input type="checkbox" checked={options[key]} onChange={e=>setOptions({...options,[key]:e.target.checked})}/>{title}</label>)}
          <button className="btn primary" type="submit" disabled={started!==null}>{t("Download figure","下载图表")}</button>
        </form>
        {started!==null&&<TaskFeedback label={t("Rendering the figure","正在渲染图表")} elapsed={elapsed}/>}
        {options.format==="pdf"&&<small>{t("PDF embeds a high-resolution image. Choose SVG for editable vectors.","PDF 内嵌高分辨率图像。可编辑矢量请选择 SVG。")}</small>}
        {children&&<div className="export-data">{children}</div>}
        {error&&<p role="alert">{t("Could not render this export.","无法渲染此次导出。")}</p>}
      </div>
    </dialog>}
  </>;
}
