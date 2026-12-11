import {ArrowRight,BookOpen,BoxSelect,ChartNoAxesColumn,Crosshair,FileUp,GitCompareArrows,HelpCircle,History,Network,SquareDashed,X} from "lucide-react";
import {createContext,useContext,useEffect,useRef,useState,type PropsWithChildren} from "react";
import {createPortal} from "react-dom";
import {useText} from "./i18n";
import {lessons,moduleHelp,tour,type GuideModule,type LessonId} from "./guideContent";

type Progress={id:LessonId;index:number;complete:boolean;route?:string;viewed:number[];practiced:number[];skipped:number[]};
type Records=Partial<Record<LessonId,Progress>>;
const progressKey="studio-guide-lessons";
const invitationKey="studio-quick-tour-seen";
const guideSignal="studio-guide-action";
const guides={tour,...lessons};
const categories=[
  ["First steps","快速入门",["tour"]],
  ["Core analysis","基础分析",["expression","neighbors","fusion","interpretation"]],
  ["Research workflows","科研工作流",["region","comparison","preserve","import"]],
] as const;
const icons={tour:BookOpen,expression:Crosshair,neighbors:Network,fusion:BoxSelect,interpretation:ChartNoAxesColumn,
  region:SquareDashed,comparison:GitCompareArrows,preserve:History,import:FileUp};
const stepTitles:Record<string,[string,string]>={dataset:["Choose a dataset","选择数据集"],modules:["Switch workspace modules","切换工作台模块"],
  view:["Choose a chart","选择图表"],canvas:["Work with the canvas","操作画布"],history:["Use analysis history","使用分析历史"],
  "expression-modality":["Switch assay","切换组学"],"expression-feature":["Find a feature","查找特征"],zoom:["Zoom into tissue","放大组织"],
  "graph-type":["Choose a graph","选择图类型"],"graph-k":["Adjust neighbors","调整邻居数量"],clusters:["Set cluster count","设置簇数"],
  "analysis-model":["Choose an analysis input","选择分析输入"],weights:["Set modality weights","设置组学权重"],
  "feature-picker":["Search the source matrix","搜索源矩阵"],"roi-tools":["Select a region","选择区域"],"roi-manager":["Manage the selection","管理选区"],
  palette:["Choose a comparison palette","选择对比色板"],"figure-export":["Export a figure","导出图表"],"data-export":["Export the analysis","导出分析数据"],
  import:["Open the importer","打开导入器"],"import-files":["Prepare the input","准备输入文件"]};
const inspectorAnchors=new Set(["expression-modality","expression-feature","graph-type","graph-k","clusters",
  "analysis-model","weights","roi-manager","feature-picker"]);
const blank=(id:LessonId):Progress=>({id,index:0,complete:false,viewed:[],practiced:[],skipped:[]});
const practiceComplete=(progress:Progress)=>{
  const required=guides[progress.id].steps.flatMap((item,i)=>item.event?[i]:[]);
  return required.length>0&&required.every(i=>progress.practiced.includes(i));
};
const add=(items:number[],index:number)=>items.includes(index)?items:[...items,index];

export function guideAction(action:string){
  window.dispatchEvent(new CustomEvent(guideSignal,{detail:action}));
}
function storedRecords():Records{
  try{
    const stored=JSON.parse(localStorage.getItem(progressKey)??"null");
    if(stored&&typeof stored==="object")return stored;
    const old=JSON.parse(localStorage.getItem("studio-guide-progress")??"null");
    if(old&&Object.hasOwn(guides,old.id)){
      const id=old.id as LessonId,index=Math.min(guides[id].steps.length-1,Math.max(0,Number(old.index)||0));
      return {[id]:{...blank(id),index,route:old.route,complete:!!old.complete,
        viewed:Array.from({length:index+Number(!!old.complete)},(_,i)=>i)}};
    }
  }catch{}
  return {};
}
function storageSet(key:string,value:string){try{localStorage.setItem(key,value);}catch{}}

const GuideContext=createContext({
  center:()=>{},start:(_id:LessonId)=>{},resume:(_id:LessonId)=>{},records:{} as Records,invited:false,dismiss:()=>{},active:false,
});
export const useGuide=()=>useContext(GuideContext);

export function GuideCatalog(){
  const t=useText(),guide=useGuide();
  return <div className="guide-library">
    {categories.map(([en,zh,ids])=><section key={en}>
      <h3>{t(en,zh)}</h3>
      <div className="guide-cards">{ids.map(id=>{
        const lesson=guides[id],progress=guide.records[id],Icon=icons[id];
        const completed=progress&&practiceComplete(progress);
        const viewed=progress?.viewed.length??0,total=lesson.steps.length;
        return <article className="guide-card" key={id}>
          <button type="button" className="guide-card-link" onClick={()=>progress?guide.resume(id):guide.start(id)}>
            <span className="guide-card-icon"><Icon size={20}/></span>
            <span className="guide-card-copy"><strong>{t(lesson.title[0],lesson.title[1])}</strong><span>{t(lesson.goal[0],lesson.goal[1])}</span>
              <small>{progress?.complete?t("Reviewed","已浏览"):viewed?t("Continue","继续学习")+" · "+viewed+"/"+total:total+" "+t("steps","步")}
                {completed?" · "+t("Practice complete","已完成实践"):""}</small>
              {viewed>0&&<progress max={total} value={viewed} aria-label={t("Steps reviewed","已浏览的步骤")}/>}
            </span>
            <ArrowRight size={17} aria-hidden="true"/>
          </button>
          {progress&&<button className="text-link guide-restart" onClick={()=>guide.start(id)}>{t("Restart","重新开始")}</button>}
        </article>;
      })}</div>
    </section>)}
  </div>;
}

export function GuideProvider({children,requested,legacyHref}:{requested:string|null;legacyHref:string}&PropsWithChildren){
  const t=useText();
  const [invited,setInvited]=useState(()=>{try{return !localStorage.getItem(invitationKey);}catch{return true;}});
  const [automatic,setAutomatic]=useState(()=>{try{return localStorage.getItem("studio-guide-auto")!=="false";}catch{return true;}});
  const [records,setRecords]=useState<Records>(storedRecords);
  const [active,setActive]=useState<LessonId>(),[center,setCenter]=useState(false);
  const snapshot=useRef(records),current=useRef<LessonId>(undefined),consumed=useRef<string|null>(null);
  const generation=useRef(0),timer=useRef<number>(undefined),lastNavigation=useRef(-Infinity);
  const centerDialog=useRef<HTMLDialogElement>(null);
  function store(value:Progress){
    snapshot.current={...snapshot.current,[value.id]:value};
    setRecords(snapshot.current);
    storageSet(progressKey,JSON.stringify(snapshot.current));
  }
  function cancel(){
    window.clearTimeout(timer.current);
    generation.current++;
  }
  function dismiss(){setInvited(false);storageSet(invitationKey,"seen");}
  function open(value:Progress,navigate:boolean){
    cancel();dismiss();setCenter(false);setActive(value.id);current.current=value.id;
    lastNavigation.current=-Infinity;
    store({...value,viewed:add(value.viewed,value.index)});
    if(navigate){
      if(value.id==="tour"&&!location.hash.startsWith("#/workspace"))location.hash="#/workspace";
      else if(value.id!=="tour")location.hash=value.route??guides[value.id].href;
    }
  }
  const start=(id:LessonId,navigate=true)=>open(blank(id),navigate);
  const resume=(id:LessonId)=>{
    const saved=snapshot.current[id]??blank(id);
    const missing=guides[id].steps.findIndex((step,i)=>step.event&&!saved.practiced.includes(i));
    open(saved.complete&&missing>=0?{...saved,complete:false,index:missing}:saved,true);
  };
  function exit(){
    const id=current.current,value=id&&snapshot.current[id];
    if(value&&/^#\/(workspace|datasets)(\/|\?|$)/.test(location.hash)){
      const [path,query]=location.hash.split("?");
      const params=new URLSearchParams(query);params.delete("tutorial");
      store({...value,route:path+(params.size?"?"+params.toString():"")});
    }
    cancel();current.current=undefined;setActive(undefined);
  }
  function advance(value:Progress){
    cancel();
    const practice=value.practiced.includes(value.index);
    const skipped=guides[value.id].steps[value.index].event&&!practice?add(value.skipped,value.index):value.skipped;
    if(value.index===guides[value.id].steps.length-1){store({...value,skipped,complete:true});return;}
    store({...value,index:value.index+1,viewed:add(value.viewed,value.index+1),skipped});
  }
  function record(action:string){
    const id=current.current,value=id&&snapshot.current[id];
    if(!value||value.complete||value.practiced.includes(value.index)||guides[value.id].steps[value.index].event!==action)return;
    const earned={...value,practiced:add(value.practiced,value.index),skipped:value.skipped.filter(i=>i!==value.index)};
    store(earned);
    if(automatic){
      const ticket=generation.current;
      timer.current=window.setTimeout(()=>{
        if(generation.current===ticket&&current.current===id&&snapshot.current[id]===earned)advance(earned);
      },matchMedia("(prefers-reduced-motion: reduce)").matches?80:185);
    }
  }
  useEffect(()=>{
    if(!requested){consumed.current=null;return;}
    if(requested===consumed.current||!Object.hasOwn(guides,requested))return;
    consumed.current=requested;start(requested as LessonId,false);
  },[requested]);
  useEffect(()=>{
    if(!center)return;
    const dialog=centerDialog.current;
    dialog?.showModal();return ()=>dialog?.close();
  },[center]);
  useEffect(()=>{
    const receive=(event:Event)=>record((event as CustomEvent<string>).detail);
    window.addEventListener(guideSignal,receive);
    return ()=>window.removeEventListener(guideSignal,receive);
  },[automatic]);
  const progress=active&&records[active];
  useEffect(()=>{
    if(!progress||progress.complete)return;
    const event=guides[progress.id].steps[progress.index].event;
    if((event==="cluster-ready"||event==="compare-ready"||event==="local-dataset")&&
      document.querySelector(`[data-guide-ready="${event}"]`)?.getClientRects().length)record(event);
  },[progress?.id,progress?.index]);
  return <GuideContext.Provider value={{center:()=>{exit();setCenter(true);},start,resume,records,invited,dismiss,active:!!active}}>
    {children}
    {center&&<dialog ref={centerDialog} className="import-dialog guide-center" aria-label={t("Task tutorials","任务教程")}
      onCancel={event=>{event.preventDefault();setCenter(false);}}>
      <div className="import-head"><div><h2>{t("Task tutorials","任务教程")}</h2>
        <p>{t("Browse the steps or practice with the live workspace.","自由浏览步骤，或在真实工作台练习。")}</p></div>
        <button className="icon-btn" aria-label={t("Close","关闭")} onClick={()=>setCenter(false)}><X size={17}/></button></div>
      <GuideCatalog/>
      <a className="text-link guide-checklist" href={legacyHref} onClick={()=>setCenter(false)}>
        {t("Open analysis checklist","打开分析清单")} <ArrowRight size={14}/></a>
    </dialog>}
    {progress&&!center&&<Coach progress={progress} exit={exit} automatic={automatic} setAutomatic={value=>{
      cancel();storageSet("studio-guide-auto",String(value));setAutomatic(value);
    }} back={()=>{
      const value=snapshot.current[progress.id];
      if(!value||value.index!==progress.index)return;
      cancel();store({...value,index:Math.max(0,value.index-1),complete:false});
    }} next={()=>{
      const value=snapshot.current[progress.id],now=performance.now();
      if(!value||value.complete||value.index!==progress.index||now-lastNavigation.current<155)return;
      lastNavigation.current=now;advance(value);
    }}/>}
  </GuideContext.Provider>;
}

function Coach({progress,exit,back,next,automatic,setAutomatic}:{progress:Progress;exit:()=>void;back:()=>void;
  next:()=>void;automatic:boolean;setAutomatic:(value:boolean)=>void}){
  const t=useText(),lesson=guides[progress.id],step=lesson.steps[progress.index];
  const bubble=useRef<HTMLDivElement>(null);
  const [dialog,setDialog]=useState<HTMLDialogElement|null>(null);
  const [frame,setFrame]=useState<{rect:DOMRect|null;left:number;top:number}>();
  useEffect(()=>{
    let raf=0;
    function locate(){
      const modal=document.querySelector<HTMLDialogElement>("dialog[open]");
      setDialog(modal);
      const specific=step.event==="cluster-focus"?".cluster-swatches button":
        step.event==="network-spot"?"[data-network-node] .chart-mark":null;
      const find=(selector:string)=>[...(modal??document).querySelectorAll<HTMLElement>(selector)]
        .find(item=>item.getClientRects().length&&!item.closest("[inert]"));
      const node=(specific&&find(specific))||find(`[data-guide="${step.anchor}"]`);
      const target=node?.getBoundingClientRect();
      const rect=target&&target.bottom>0&&target.top<innerHeight&&target.right>0&&target.left<innerWidth?target:null;
      const {width=365,height=282}=bubble.current?.getBoundingClientRect()??{};
      const maxLeft=Math.max(12,innerWidth-width-16),maxTop=Math.max(12,innerHeight-height-14);
      const side=rect&&rect.right+width+24<=innerWidth?rect.right+12:
        rect&&rect.left>=width+24?rect.left-width-12:null;
      const left=side??(rect?Math.min(maxLeft,Math.max(12,rect.left)):maxLeft);
      const top=side!==null&&rect?Math.min(maxTop,Math.max(12,rect.top)):
        rect&&rect.bottom+height+26<innerHeight?rect.bottom+12:
          rect&&rect.top>height+26?rect.top-height-12:maxTop;
      setFrame({rect,left,top});
    }
    const update=()=>{cancelAnimationFrame(raf);raf=requestAnimationFrame(locate);};
    const mutator=new MutationObserver(records=>{if(records.some(record=>!bubble.current?.contains(record.target)))update();});
    mutator.observe(document.body,{childList:true,subtree:true,attributes:true,
      attributeFilter:["inert","aria-expanded","data-open","open"]});
    window.addEventListener("resize",update);
    window.addEventListener("scroll",update,true);
    window.addEventListener("hashchange",update);
    update();
    return ()=>{mutator.disconnect();window.removeEventListener("resize",update);window.removeEventListener("scroll",update,true);
      window.removeEventListener("hashchange",update);cancelAnimationFrame(raf);};
  },[step,progress.complete]);
  useEffect(()=>{
    function close(event:KeyboardEvent){
      if(event.key==="Escape"&&!event.defaultPrevented&&!document.querySelector("dialog[open]")){event.preventDefault();exit();}
    }
    document.addEventListener("keydown",close);
    return ()=>document.removeEventListener("keydown",close);
  },[exit]);
  const rect=!progress.complete&&frame?.rect;
  const canReveal=inspectorAnchors.has(step.anchor)||step.anchor==="import-files";
  function reveal(){
    if(step.anchor==="import-files"&&!document.querySelector("[data-guide=import-files]")){
      document.querySelector<HTMLButtonElement>(".route-content [data-guide=import]")?.click();
      return;
    }
    const toggle=document.querySelector<HTMLButtonElement>(".route-content [data-guide=inspector-toggle]");
    if(toggle?.getAttribute("aria-expanded")==="false")toggle.click();
    requestAnimationFrame(()=>document.querySelector<HTMLElement>(`.route-content [data-guide="${step.anchor}"]`)
      ?.scrollIntoView({block:"nearest",inline:"nearest"}));
  }
  return createPortal(<>
    {rect&&<div className="guide-target" aria-hidden="true" style={{left:Math.max(2,rect.left-4),top:Math.max(2,rect.top-4),
      width:Math.min(rect.width+8,innerWidth-4),height:Math.min(rect.height+8,innerHeight-4)}}/>}
    <div className="guide-coach" role="region" aria-label={t("Tutorial progress","教程进度")} ref={bubble}
      style={frame?{left:frame.left,top:frame.top}:undefined}>
      <header><span className="coach-label"><BookOpen size={15}/>{t(lesson.title[0],lesson.title[1])}</span>
        <button className="icon-btn" aria-label={t("Exit tutorial","退出教程")} onClick={exit}><X size={16}/></button></header>
      <div className="coach-segments" aria-hidden="true">{lesson.steps.map((_,index)=><i key={index}
        data-stage={progress.practiced.includes(index)?"practiced":index===progress.index?"current":progress.viewed.includes(index)?"viewed":"next"}/>)}</div>
      <div key={progress.index} className="coach-content" aria-live="polite">
        <p className="guide-step">{progress.complete?t("Complete","已完成"):`${progress.index+1} / ${lesson.steps.length}`}</p>
        <h3>{progress.complete?(practiceComplete(progress)?t("Practice complete","已完成实践"):t("Walkthrough reviewed","已浏览完成")):
          t(stepTitles[step.anchor]?.[0]??"Explore the workspace",stepTitles[step.anchor]?.[1]??"探索工作台")}</h3>
        <p>{progress.complete?(practiceComplete(progress)?t("All required actions were recorded.","已记录全部必要操作。"):
          t("You can revisit any remaining practice steps.","你可以返回尚未完成的步骤进行练习。")):t(...step.text)}</p>
        {!progress.complete&&step.event&&<small className={progress.practiced.includes(progress.index)?"coach-success":""}>
          {progress.practiced.includes(progress.index)?t("Action completed","操作已完成"):
            t("Try the action or continue reading.","可实际操作，也可继续浏览。")}</small>}
        {!progress.complete&&progress.skipped.length>0&&!progress.viewed.includes(progress.index)&&
          <small>{t("This step may need a previous result. Use Back to try the earlier action.","此步骤可能需要前面的结果。可以返回补做操作。")}</small>}
      </div>
      <label className="coach-auto"><input type="checkbox" checked={automatic} onChange={e=>setAutomatic(e.target.checked)}/>
        {t("Continue automatically after actions","操作完成后自动继续")}</label>
      <footer>
        {!progress.complete&&progress.index>0&&<button className="btn secondary" onClick={back}>{t("Back","上一步")}</button>}
        {progress.complete?<button className="btn primary" onClick={exit}>{t("Done","完成")}</button>:
          <button className="btn primary" onClick={next}>{progress.index+1===lesson.steps.length?t("Finish","结束浏览"):t("Next","下一步")}</button>}
      </footer>
      {!progress.complete&&!frame?.rect&&<div className="coach-fallback">
          {canReveal&&<button className="text-link" type="button" onClick={reveal}>{t("Find the control","定位控件")}</button>}
          <a className="text-link" href={lesson.href} target="_blank" rel="noopener">{t("Open example in a new tab","在新标签页打开示例")}</a>
      </div>}
    </div>
  </>,dialog??document.body);
}

export function GuideInvitation(){
  const t=useText(),guide=useGuide();
  if(!guide.invited||guide.active)return null;
  return <div className="guide-invite">
    <button className="text-link" onClick={()=>guide.start("tour")}><BookOpen size={14}/>{t("Quick tour","快速入门")}</button>
    <button className="icon-btn" title={t("Skip tour","暂时跳过")} aria-label={t("Skip tour","暂时跳过")} onClick={guide.dismiss}><X size={13}/></button>
  </div>;
}

export function ModuleHelp({module}:{module:GuideModule}){
  const t=useText(),guide=useGuide(),help=moduleHelp[module];
  return <details className="tool-disclosure" data-guide="help">
    <summary className="btn secondary"><HelpCircle size={15}/>{t("How to use","使用帮助")}</summary>
    <div className="tool-pop">
      <p>{t(...help.copy)}</p>
      <small>{t("Tutorial links open the Human Lymph Node example.","教程链接会打开人类淋巴结示例。")}</small>
      {help.lessons.map(id=><button className="text-link" type="button" key={id} onClick={()=>guide.start(id)}>{t(...lessons[id].title)}</button>)}
      <a className="text-link" href={"#/learn/methods?demo="+help.method}>{t("See the method","查看方法")}</a>
      <button className="text-link" type="button" onClick={guide.center}>{t("All tutorials","所有教程")}</button>
    </div>
  </details>;
}
