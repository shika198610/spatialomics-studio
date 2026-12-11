import {createContext,useCallback,useContext,useEffect,useMemo,useState,type ReactNode} from "react";
import {Hand,Lasso,Link2,MousePointer2,SquareDashed,Unlink2,X} from "lucide-react";
import type {Slice} from "./data";
import type {Dataset} from "./datasets";
import {useText} from "./i18n";
import {inside,positionVersion,type Boundary} from "./spatialSelection";
import {saveCsv,saveJson} from "./exportFiles";
import {guideAction} from "./Guide";
import type {View} from "./Plot";
import type {WorkspaceMode} from "./analysisApi";

type Tool="select"|"pan"|"rectangle"|"lasso";
export type RoiSelection={ids:string[];boundary?:Boundary};
type LocalState={tool:Tool;spot:number|null;view:View;selection?:RoiSelection};
type LinkOptions={view:boolean;spot:boolean;selection:boolean};
const initial:LocalState={tool:"select",spot:null,view:{k:1,x:0,y:0}};
const unlinked={view:false,spot:false,selection:false};
type Region={id:string;name:string;dataset:string;version:string;ids:string[];boundary?:Boundary;created:string;note:string;color:string;visible:boolean;source:"spatial"};
function useRegions(dataset:Dataset,data:Slice,mode:WorkspaceMode,navigate:(module:WorkspaceMode)=>void,
  example?:RoiSelection,exampleSpot?:number){
  const storage="studio-roi:"+dataset.id;
  const version=useMemo(()=>positionVersion(data.spots),[data]);
  const readRegions=()=>{const saved=JSON.parse(localStorage.getItem(storage)??"[]");return Array.isArray(saved)?saved as Region[]:[];};
  const [regions,setRegions]=useState<Region[]>(()=>{try{return readRegions();}catch{return [];}});
  const [locals,setLocals]=useState<Partial<Record<WorkspaceMode,LocalState>>>(()=>
    example||exampleSpot!==undefined?{[mode]:{...initial,selection:example,spot:exampleSpot??null}}:{});
  const [link,setLink]=useState({enabled:false, options:unlinked, shared:initial});
  const local=locals[mode]??initial;
  const selection=link.enabled&&link.options.selection?link.shared.selection:local.selection;
  const spot=link.enabled&&link.options.spot?link.shared.spot:local.spot;
  const view=link.enabled&&link.options.view?link.shared.view:local.view;
  const update=useCallback(<K extends keyof LocalState,>(key:K,value:LocalState[K])=>{
    if(key!=="tool"&&link.enabled&&link.options[key as keyof LinkOptions]){
      setLink(current=>({...current,shared:{...current.shared,[key]:value}}));
    }else{
      setLocals(current=>({...current,[mode]:{...(current[mode]??initial),[key]:value}}));
    }
  },[link.enabled,link.options,mode]);
  const setView=useCallback((value:View)=>update("view",value),[update]);
  const setSelection=(value:RoiSelection|undefined)=>update("selection",value);
  const setTool=(value:Tool)=>update("tool",value);
  const setSpot=useCallback((index:number|null)=>{
    update("spot",index);
    if(index!==null)guideAction("spot");
  },[update]);
  const [temporaryPan,setTemporaryPan]=useState(false);
  useEffect(()=>{
    const stop=()=>setTemporaryPan(false);
    const down=(event:KeyboardEvent)=>{
      const target=event.target instanceof Element?event.target:null;
      if(event.defaultPrevented||document.querySelector("dialog[open]")||target?.closest("input,select,textarea,[contenteditable]"))return;
      if(event.code==="Space"&&!target?.closest("button,[role=button]")&&document.querySelector(".workbench:hover")){
        event.preventDefault();
        setTemporaryPan(true);
      }
      if(event.key==="Escape")setSpot(null);
    };
    const up=(event:KeyboardEvent)=>{if(event.code==="Space")stop();};
    window.addEventListener("keydown",down);
    window.addEventListener("keyup",up);
    window.addEventListener("blur",stop);
    return ()=>{window.removeEventListener("keydown",down);window.removeEventListener("keyup",up);window.removeEventListener("blur",stop);};
  },[setSpot]);
  const [error,setError]=useState(false);
  const [feedback,setFeedback]=useState<"saved"|"transferred">();
  const spotIds=useMemo(()=>new Set(data.spots.map(spot=>spot[0])),[data]);
  const selected=useMemo(()=>new Set(selection?.ids),[selection]);
  const valid=(r:Region)=>r.dataset===dataset.id&&r.version===version&&r.ids.every(id=>spotIds.has(id));
  const boundary=(shape:Boundary)=>{
    if((shape.kind==="lasso"&&shape.points.length<3)||(shape.kind==="rectangle"&&shape.points.length!==2)) return;
    const ids=data.spots.filter(([,x,y])=>inside([x,y],shape)).map(([id])=>id);
    setSelection({boundary:shape,ids});
    if(ids.length)guideAction("roi-selected");
  };
  useEffect(()=>{
    const sync=(event:StorageEvent)=>{if(event.key===storage){try{setRegions(readRegions());}catch{setError(true);}}};
    window.addEventListener("storage",sync);
    return ()=>window.removeEventListener("storage",sync);
  },[storage]);
  function updateRegions(change:(items:Region[])=>Region[]){
    try{
      const latest=readRegions(),next=change(latest);
      localStorage.setItem(storage,JSON.stringify(next));setRegions(next);setError(false);
      return next!==latest;
    }catch{setError(true);return false;}
  }
  return {tool:local.tool,temporaryPan,setTool,spot,setSpot,view,setView,selection,selected,setSelection,boundary,error,regions,valid,mode,link,feedback,
    toggleLink(){
      setLink(link.enabled?{...link,enabled:false}:{...link,enabled:true,shared:local});
    },
    setLinkOption(key:keyof LinkOptions,checked:boolean){
      setLink(current=>({...current,options:{...current.options,[key]:checked},
        shared:checked?{...current.shared,[key]:local[key]}:current.shared}));
    },
    transfer(target:WorkspaceMode,value:RoiSelection,confirmReplace:()=>boolean){
      if(target===mode||!value.ids.length||!value.ids.every(id=>spotIds.has(id)))return;
      const previous=link.enabled&&link.options.selection?link.shared.selection:locals[target]?.selection;
      if(previous?.ids.length&&previous!==value&&!confirmReplace())return;
      if(link.enabled&&link.options.selection)setLink(current=>({...current,shared:{...current.shared,selection:value}}));
      else setLocals(current=>({...current,[target]:{...(current[target]??initial),selection:value}}));
      setFeedback("transferred");
      navigate(target);
    },
    outlines:regions.filter((r):r is Region&{boundary:Boundary}=>!!r.boundary&&r.visible&&valid(r)),
    save(name:string){
      if(!selection?.ids.length||!name.trim()||regions.length>=20) return;
      const id=crypto.randomUUID();
      if(updateRegions(current=>current.length>=20?current:[...current,{...selection,id,name:name.trim(),dataset:dataset.id,version,
        created:new Date().toISOString(),note:"",color:"#2563eb",visible:true,source:"spatial"}])){
        setFeedback("saved");
        guideAction("roi-saved");
      }
    },
    change(id:string,changes:Partial<Region>){updateRegions(current=>current.map(r=>r.id===id?{...r,...changes}:r));},
    remove(id:string){updateRegions(current=>current.filter(r=>r.id!==id));},
  };
}
const RoiContext=createContext<ReturnType<typeof useRegions>|null>(null);
export const useRoi=()=>useContext(RoiContext);

export function RoiProvider({dataset,data,mode,navigate,example,exampleSpot,children}:{
  dataset:Dataset;data:Slice;mode:WorkspaceMode;navigate:(module:WorkspaceMode)=>void;example?:RoiSelection;
  exampleSpot?:number;children:ReactNode;
}){
  return <RoiContext.Provider value={useRegions(dataset,data,mode,navigate,example,exampleSpot)}>{children}</RoiContext.Provider>;
}

export function LinkControl(){
  const roi=useRoi()!,t=useText();
  const options=[["view",t("Spatial camera","空间视野")],["spot",t("Selected position","选中位点")],
    ["selection",t("Current ROI","当前选区")]] as const;
  return <details className="tool-disclosure workspace-link" onKeyDown={event=>{
    if(event.key==="Escape"&&event.currentTarget.open){
      event.preventDefault();event.currentTarget.open=false;event.currentTarget.querySelector("summary")?.focus();
    }
  }}>
    <summary className="btn secondary">{roi.link.enabled?<Link2 size={15}/>:<Unlink2 size={15}/>}
      {roi.link.enabled?t("Linked","跨模块联动"):t("Independent","独立分析")}</summary>
    <div className="tool-pop">
      <label className="analysis-check"><input type="checkbox" checked={roi.link.enabled} onChange={roi.toggleLink}/>
        {t("Link workspace modules","联动工作台模块")}</label>
      <p>{t("Linking starts from this module. Turning it off restores each module’s independent state.",
        "以当前模块为联动来源。关闭时恢复各模块的独立状态。")}</p>
      {options.map(([key,label])=><label className="analysis-check" key={key}>
        <input type="checkbox" disabled={!roi.link.enabled} checked={roi.link.options[key]}
          onChange={e=>roi.setLinkOption(key,e.target.checked)}/>{label}</label>)}
    </div>
  </details>;
}

export function RoiTools(){
  const roi=useRoi(),t=useText();
  if(!roi) return null;
  const buttons=[[MousePointer2,"select",t("Select spot","选择位点")],[Hand,"pan",t("Pan tool","平移工具")],
    [SquareDashed,"rectangle",t("Rectangle ROI","矩形选区")],[Lasso,"lasso",t("Lasso ROI","套索选区")]] as const;
  return <div className="roi-tools" data-guide="roi-tools" role="group" aria-label={t("Spatial selection","空间选择")}>
    {buttons.map(([Icon,mode,label])=><button type="button" key={mode} title={label} aria-label={label}
      aria-pressed={roi.tool===mode} onClick={()=>roi.setTool(mode)}><Icon size={14}/></button>)}
    <button type="button" title={t("Clear ROI","清除选区")} aria-label={t("Clear ROI","清除选区")}
      disabled={!roi.selection} onClick={()=>roi.setSelection(undefined)}><X size={14}/></button>
  </div>;
}

export function RoiManager({dataset,data,labels,values}:{dataset:Dataset;data:Slice;labels?:number[];values?:number[]}){
  const roi=useRoi(),t=useText();
  const [name,setName]=useState(""), [a,setA]=useState(""),[b,setB]=useState("");
  const selected=roi?.selected;
  const subset=useMemo(()=>selected?.size?data.spots.flatMap(([id],index)=>selected.has(id)?[index]:[]):[],[data,selected]);
  if(!roi) return null;
  const chosen=roi.regions.filter(r=>roi.valid(r));
  const transfer=(value:RoiSelection)=><select className="select-feature" value=""
    aria-label={t("Apply ROI in another module","将选区应用到其他模块")}
    onChange={e=>roi.transfer(e.target.value as WorkspaceMode,value,()=>window.confirm(t(
      "Replace the target module’s temporary ROI? Saved regions will be kept.","替换目标模块的临时选区？已保存区域将保留。")))}>
    <option value="" disabled>{t("Apply in…","应用到…")}</option>
    {([["explore",t("Explore","探索")],["graph",t("Graph Lab","图结构实验室")],
      ["clustering",t("Clustering","聚类")],["compare",t("Compare","结果比较")]] as const).filter(([id])=>id!==roi.mode)
      .map(([id,label])=><option key={id} value={id}>{label}</option>)}
  </select>;
  const composition=new Map<number,number>();
  if(labels) subset.forEach(i=>composition.set(labels[i],(composition.get(labels[i])??0)+1));
  const left=chosen.find(r=>r.id===a),right=chosen.find(r=>r.id===b);
  const rightIds=right&&new Set(right.ids),leftIds=left&&new Set(left.ids);
  const summary=(rows:number[])=>values&&rows.length?(rows.reduce((sum,i)=>sum+values[i],0)/rows.length).toPrecision(4):"—";
  const distribution=(values&&subset.length)?subset.map(i=>values[i]).sort((x,y)=>x-y):[];
  return <details className="analysis-advanced roi-manager" data-guide="roi-manager">
    <summary>{t("Regions of interest","感兴趣区域")} · {subset.length.toLocaleString()}</summary>
    {subset.length?<p>{subset.length.toLocaleString()} / {data.spots.length.toLocaleString()} · {(subset.length/data.spots.length*100).toFixed(1)}%</p>:
      <div className="empty-actions">
        <button type="button" className="text-link" onClick={()=>roi.setTool("rectangle")}>{t("Draw rectangle","开始框选")}</button>
        <button type="button" className="text-link" onClick={()=>roi.setTool("lasso")}>{t("Draw lasso","开始套索")}</button>
      </div>}
    {!!subset.length&&roi.selection&&<><p>{roi.link.enabled&&roi.link.options.selection
      ?t("Linked ROI","联动选区"):t("Temporary selection","临时选区")}</p>
      {labels&&<small>{t("Highlights and statistics use this region. Clustering uses the whole slice.",
        "高亮和统计使用此选区。聚类仍使用完整切片。")}</small>}
      {transfer(roi.selection)}</>}
    {distribution.length>0&&<><p>{t("Feature mean X","特征均值 X")} · {summary(subset)}</p>
      <p>{t("Feature X · P25 / P50 / P75","特征 X · 25 / 50 / 75 百分位")} · {
        [.25,.5,.75].map(q=>Number(distribution[Math.round((distribution.length-1)*q)].toPrecision(4))).join(" / ")}</p></>}
    {composition.size>0&&<p>{[...composition].sort(([x],[y])=>x-y).map(([i,n])=>t("Cluster ","簇 ")+(i+1)+" · "+n).join(" / ")}</p>}
    <form className="compact-form" onSubmit={event=>{event.preventDefault();roi.save(name);setName("");}}>
      <input className="select-feature" placeholder={t("ROI name","区域名称")} aria-label={t("ROI name","区域名称")}
        value={name} maxLength={80} onChange={e=>setName(e.target.value)}/>
      <button className="btn secondary" disabled={!subset.length||!name.trim()||roi.regions.length>=20}>{t("Save ROI","保存区域")}</button>
    </form>
    {roi.error&&<p role="alert">{t("Browser storage could not save this region.","浏览器无法保存该区域。")}</p>}
    {roi.feedback&&<small role="status">{roi.feedback==="saved"?t("Saved to this slice’s library.","已加入此切片的区域库。"):
      t("Region applied. Its saved copy is unchanged.","选区已应用，已保存区域保持原样。")}</small>}
    {roi.regions.map(region=><div className="roi-record" key={region.id}>
      <input className="select-feature" aria-label={t("Rename ROI","重命名区域")} value={region.name} onChange={e=>roi.change(region.id,{name:e.target.value})}/>
      <input type="color" aria-label={t("ROI color","区域颜色")} value={region.color} onChange={e=>roi.change(region.id,{color:e.target.value})}/>
      <textarea aria-label={t("ROI notes","区域备注")} placeholder={t("Notes","备注")} value={region.note} onChange={e=>roi.change(region.id,{note:e.target.value})}/>
      <label><input type="checkbox" checked={region.visible} onChange={e=>roi.change(region.id,{visible:e.target.checked})}/>{t("Show boundary","显示边界")}</label>
      <button disabled={!roi.valid(region)} onClick={()=>{roi.setSelection(region);roi.setTool("select");guideAction("roi-restored");}}>{t("Restore ROI","恢复区域")}</button>
      {roi.valid(region)&&transfer(region)}
      <button onClick={()=>saveJson(region.name,region)}>JSON</button>
      <button disabled={!roi.valid(region)} onClick={()=>{
        const ids=new Set(region.ids);
        saveCsv(region.name,["dataset","position","x","y","cluster","feature_x"],data.spots.flatMap(([id,x,y],i)=>
          ids.has(id)?[[dataset.id,id,x,y,labels?labels[i]+1:null,values?.[i]]]:[]));
      }}>CSV</button>
      <button onClick={()=>roi.remove(region.id)}>{t("Delete","删除")}</button>
      {!roi.valid(region)&&<small>{t("Source positions have changed.","源数据位点已变更。")}</small>}
    </div>)}
    {chosen.length>=2&&<fieldset><legend>{t("Compare saved ROIs","比较已保存区域")}</legend>
      {[["A",a,setA],["B",b,setB]].map(([label,value,change])=><select key={label as string} aria-label={"ROI "+label}
        value={value as string} onChange={e=>(change as (value:string)=>void)(e.target.value)}>
        <option value="">{label as string}</option>{chosen.map(r=><option key={r.id} value={r.id}>{r.name}</option>)}</select>)}
      {left&&right&&<p>{t("Shared positions","重叠位点")} · {left.ids.filter(id=>rightIds?.has(id)).length} · A {left.ids.length} / B {right.ids.length}
        {values&&<><br/>{t("Mean X A / B","均值 X A / B")} · {summary(data.spots.flatMap(([id],i)=>leftIds?.has(id)?[i]:[]))} / {summary(data.spots.flatMap(([id],i)=>rightIds?.has(id)?[i]:[]))}</>}
        <br/>{t("Regions can share positions. Treat comparisons as descriptive.","选区可能重叠，比较结果只用于描述。")}</p>}
    </fieldset>}
  </details>;
}
