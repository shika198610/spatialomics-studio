import {useEffect,useId,useRef,useState,type FormEvent} from "react";
import {FileUp,Trash2,X} from "lucide-react";
import {readTask,type RequestError,type TaskState} from "./analysisApi";
import {type Dataset,useRefreshCatalog,workspaceHref} from "./datasets";
import {useText} from "./i18n";
import {TaskFeedback,useElapsed} from "./TaskFeedback";
import {guideAction} from "./Guide";

type Options={token:string;types:Record<string,{label:[string,string];states:string[]}>;limit_bytes:number;limit_files:number};
type Entry={file:File;key:string;modality:string;id:string;state:string;mark:string;kind:"matrix"|"columns";keyAxis:string;flip:boolean;x:string;y:string;obs:string};
type UploadProgress={sent:number;total:number};

async function api<T>(path:string, signal?:AbortSignal, token?:string, method="GET", payload?:object):Promise<T> {
  const response=await fetch("/api/"+path,{signal,method,
    headers:{...(token?{"X-Studio-Local-Token":token}:{}),...(payload?{"Content-Type":"application/json"}:{})},
    body:payload?JSON.stringify(payload):undefined,cache:"no-store"});
  if (response.status===204&&response.ok) return undefined as T;
  const data=await response.json().catch(()=>null);
  if (!response.ok||!data) throw data?.detail??{code:"local_only"};
  return data;
}

function sendFile(path:string, file:File, token:string, signal:AbortSignal, progress:(sent:number)=>void) {
  return new Promise<void>((resolve,reject)=>{
    const xhr=new XMLHttpRequest();
    const abort=()=>xhr.abort();
    signal.addEventListener("abort",abort,{once:true});
    xhr.open("PUT","/api/"+path);
    xhr.setRequestHeader("X-Studio-Local-Token",token);
    xhr.setRequestHeader("Content-Type","application/octet-stream");
    xhr.upload.onprogress=event=>progress(event.loaded);
    xhr.onload=()=>{
      if (xhr.status===204) {resolve();return;}
      let error;
      try {error=JSON.parse(xhr.responseText).detail;} catch {}
      reject(error??{code:"upload_session"});
    };
    xhr.onerror=xhr.onabort=()=>reject({code:"upload_session"});
    xhr.onloadend=()=>signal.removeEventListener("abort",abort);
    xhr.send(file);
  });
}

export function useImportError() {
  const t=useText();
  const messages:Record<string,[string,string]>={
    local_only:["Start the local analysis service to manage datasets.","请启动本地分析服务后管理数据集。"],
    forbidden_origin:["Open dataset management from this localhost application.","请从本地主机上的平台页面打开数据管理。"],
    upload_type:["Choose standalone H5AD files.","请选择独立的 H5AD 文件。"],
    upload_size:["The file size differs from the declaration or exceeds the limit.","文件长度与声明不符或超出限制。"],
    upload_manifest:["Check the dataset fields and unique modality IDs.","请检查数据集信息和组学 ID，确保 ID 唯一。"],
    upload_validation:["The H5AD structure or declared fields are invalid. Check X, coordinates, and position IDs.","H5AD 结构或声明字段无效。请检查 X、坐标和位点 ID。"],
    unsupported_modality:["No adapter is registered for this modality.","该组学尚无可用适配器。"],
    unsupported_processing:["The input state or values do not match the selected modality.","声明的输入状态或数值与所选组学不符。"],
    position_mismatch:["Modalities must contain the same position IDs and matching coordinates.","各组学必须具备相同的位点 ID 和一致的坐标。"],
    upload_busy:["Another local import is active.","另有本地导入正在进行。"],
    upload_storage:["Local storage is unavailable or has insufficient space.","本地存储不可用或空间不足。"],
    upload_session:["The local file transfer did not finish. Try again.","本地文件传输未完成，请重试。"],
    upload_status:["Import status is unavailable. Check Local imports before starting another upload.","无法读取导入状态。再次上传前请先查看本地导入列表。"],
    retire_failed:["The local dataset could not be archived.","无法归档该本地数据集。"],
  };
  return (error:unknown)=>t(...(messages[(error as RequestError|null)?.code??""]??["The local import failed. Check the analysis service and try again.","本地导入失败。请检查分析服务后重试。"]));
}

export async function retireDataset(dataset:Dataset) {
  const {token}=await api<Options>("import-options");
  await api(`local-datasets/${dataset.id}`,undefined,token,"DELETE");
}

export function DatasetImport({onClose}:{onClose:()=>void}) {
  const t=useText(), describe=useImportError(), refresh=useRefreshCatalog();
  const title=useId(), dialog=useRef<HTMLDialogElement>(null), upload=useRef<AbortController|null>(null);
  const [options,setOptions]=useState<Options>(), [entries,setEntries]=useState<Entry[]>([]);
  const [error,setError]=useState<string>(), [working,setWorking]=useState(false), [hover,setHover]=useState(false);
  const [started,setStarted]=useState<number|null>(null), [progress,setProgress]=useState<UploadProgress>(), [task,setTask]=useState<TaskState>();
  const elapsed=useElapsed(started);
  useEffect(()=>{
    const controller=new AbortController();
    dialog.current?.showModal();
    api<Options>("import-options",controller.signal).then(setOptions).catch(()=>{
      if (!controller.signal.aborted) setError("local_only");
    });
    return ()=>{controller.abort();upload.current?.abort();};
  },[]);

  function addFiles(files: FileList|null) {
    if (!options||!files||working) return;
    setError(undefined);
    const next=[...files];
    if (next.some(file=>!file.name.toLowerCase().endsWith(".h5ad")||!file.size)) {setError("upload_type");return;}
    if (entries.length+next.length>options.limit_files||[...entries.map(entry=>entry.file),...next].reduce((sum,file)=>sum+file.size,0)>options.limit_bytes) {
      setError("upload_size");return;
    }
    setEntries(previous=>[...previous,...next.map(file=>({file,key:crypto.randomUUID(),modality:"",id:"",state:"",mark:"",
      kind:"matrix" as const,keyAxis:"obsm/spatial",flip:false,x:"obs/x",y:"obs/y",obs:""}))]);
  }

  function change(key:string, patch:Partial<Entry>) {
    setEntries(previous=>previous.map(entry=>entry.key===key?{...entry,...patch}:entry));
  }

  async function submit(event:FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!options||!entries.length||working) return;
    const fields=new FormData(event.currentTarget), signalController=new AbortController();
    const signal=signalController.signal;
    upload.current=signalController;
    const selected=entries.map(({file,modality,id,state,mark,kind,keyAxis,flip,x,y,obs})=>({filename:file.name,size:file.size,type:modality,
      id,input_state:state,...(mark?{mark}:{}),...(obs?{position_ids:obs}:{}),
      coordinates:kind==="matrix"?{kind,key:keyAxis,axes:flip?[1,0]:[0,1]}:{kind,x,y}}));
    const total=entries.reduce((sum,entry)=>sum+entry.file.size,0);
    setWorking(true);setError(undefined);setTask(undefined);setStarted(Date.now());setProgress({sent:0,total});
    let session: string|undefined, committed=false;
    try {
      const request={name:fields.get("name"),species:fields.get("species"),tissue:fields.get("tissue"),assay:fields.get("assay"),modalities:selected};
      const {token}=options;
      session=(await api<{id:string}>("local-imports",signal,token,"POST",request)).id;
      let bytes=0;
      for (const [index,{file}] of entries.entries()) {
        await sendFile(`local-imports/${session}/files/${index}`,file,token,signal,sent=>setProgress({sent:bytes+sent,total}));
        bytes+=file.size;
      }
      await api(`local-imports/${session}/commit`,signal,token,"POST");
      committed=true;
      setProgress(undefined);
      let missing=0;
      while (!signal.aborted) {
        const current=await readTask(session,signal);
        if (current) {
          setTask(current);
          if (current.status==="failed"||current.status==="cancelled") throw current.error??{code:"upload_session"};
          if (current.status==="completed"&&current.result) {
            await refresh();
            guideAction("import-ready");
            location.hash=workspaceHref(current.result.dataset);
            onClose();
            return;
          }
          missing=0;
        } else if (++missing>=8) {
          await refresh();
          throw {code:"upload_status"};
        }
        await new Promise(resolve=>window.setTimeout(resolve,350));
      }
    } catch (failure) {
      if (!signal.aborted) setError((failure as RequestError)?.code??"upload_session");
    } finally {
      if (session&&!committed) await api(`local-imports/${session}`,undefined,options.token,"DELETE").catch(()=>{});
      if (!signal.aborted) {setWorking(false);setStarted(null);}
      upload.current=null;
    }
  }

  const stateNames:Record<string,[string,string]>={
    count_like_before_total_log:["Counts before total scaling","全量归一前计数"],
    adt_input_before_clr:["ADT counts before CLR","CLR 前 ADT 计数"],
    published_adt_unknown_normalization:["Published ADT, normalization unknown","发布 ADT，归一化未知"],
    peak_counts_before_tfidf:["Sparse peak counts before TF-IDF","TF-IDF 前稀疏峰计数"],
    histone_peak_counts:["Sparse CUT&Tag peak counts","稀疏 CUT&Tag 峰计数"],
  };
  return <dialog className="import-dialog" ref={dialog} aria-labelledby={title} onCancel={event=>{event.preventDefault();if(!working)onClose();}}>
    <div className="import-head"><h2 id={title}>{t("Import dataset","导入数据集")}</h2>
      <button className="icon-btn" type="button" disabled={working} onClick={onClose} aria-label={t("Close import","关闭导入")}><X size={20}/></button></div>
    <form onSubmit={submit}>
      <p>{t("Files stay on this computer. Use one H5AD or paired files with identical position IDs and coordinates.",
        "文件保存在本机。支持单个 H5AD，或位点 ID 与坐标一致的配对文件。")}</p>
      <p><a href="/examples/teaching-rna-counts.h5ad" download className="text-link">
        {t("Download synthetic teaching RNA H5AD","下载合成教学 RNA H5AD")}</a>{" "}
        {t("Use RNA, counts before total scaling, and obsm/spatial.","请选择 RNA、全量归一前计数，坐标使用 obsm/spatial。")}</p>
      {!options&&!error&&<p role="status">{t("Connecting to the local analysis service…","正在连接本地分析服务…")}</p>}
      <fieldset disabled={working||!options} data-guide="import-files">
        <label className="file-drop" data-hover={hover||undefined} onDragOver={event=>{event.preventDefault();setHover(true);}}
          onDragLeave={()=>setHover(false)} onDrop={event=>{event.preventDefault();setHover(false);addFiles(event.dataTransfer.files);}}>
          <FileUp size={20}/><span>{t("Choose or drop H5AD files","选择或拖入 H5AD 文件")}</span>
          <small>{t("Up to 6 files · 512 MiB total","最多 6 个文件 · 合计 512 MiB")}</small>
          <input type="file" multiple accept=".h5ad" aria-label={t("H5AD files","H5AD 文件")} onChange={event=>{addFiles(event.currentTarget.files);event.currentTarget.value="";}}/>
        </label>
        <div className="import-grid">
          {([["name",t("Dataset name","数据集名称")],["species",t("Species","物种")],["tissue",t("Tissue","组织")],["assay",t("Assay technology","测序技术")]]).map(([id,label])=>
            <label key={id}>{label}<input name={id} required maxLength={100}/></label>)}
        </div>
        {entries.map(entry=><section className="import-file" key={entry.key}>
          <div><b>{entry.file.name}</b><button type="button" className="icon-btn" aria-label={t("Remove file","移除文件")+" "+entry.file.name}
            onClick={()=>setEntries(previous=>previous.filter(item=>item.key!==entry.key))}><Trash2 size={14}/></button></div>
          <div className="import-grid">
            <label>{t("Modality","组学")}<select aria-label={t("Modality","组学")} required value={entry.modality} onChange={event=>{
              const kind=event.target.value;
              const ids:Record<string,string>={rna:"RNA",protein:"Protein",atac:"ATAC",histone:"Histone"};
              change(entry.key,{modality:kind,id:ids[kind]??kind,state:"",mark:""});
            }}><option value="">{t("Select a modality","选择组学")}</option>{Object.entries(options?.types??{}).map(([kind,value])=><option value={kind} key={kind}>{t(...value.label)}</option>)}</select></label>
            <label>{t("Source matrix state","源矩阵状态")}<select aria-label={t("Source matrix state","源矩阵状态")} required value={entry.state} onChange={event=>change(entry.key,{state:event.target.value})}>
              <option value="">{t("Confirm the source state","确认源矩阵状态")}</option>{options?.types[entry.modality]?.states.map(state=><option key={state} value={state}>{stateNames[state]?t(...stateNames[state]):state}</option>)}
            </select></label>
            {entry.modality==="histone"&&<label>{t("Histone mark","组蛋白标记")}<select aria-label={t("Histone mark","组蛋白标记")} required value={entry.mark} onChange={event=>change(entry.key,{mark:event.target.value,id:event.target.value})}>
              <option value="">{t("Select a mark","选择标记")}</option><option>H3K27ac</option><option>H3K4me3</option></select></label>}
            <label>{t("Modality ID","组学 ID")}<input required pattern="[A-Za-z][A-Za-z0-9\-]{0,23}" value={entry.id} onChange={event=>change(entry.key,{id:event.target.value})}/></label>
          </div>
          <details><summary>{t("Coordinate and position fields","坐标与位点字段")}</summary><div className="import-grid">
            <label>{t("Coordinate source","坐标来源")}<select aria-label={t("Coordinate source","坐标来源")} value={entry.kind} onChange={event=>change(entry.key,{kind:event.target.value as Entry["kind"]})}>
              <option value="matrix">{t("Coordinate matrix","坐标矩阵")}</option><option value="columns">{t("Separate x / y columns","独立 x / y 列")}</option>
            </select></label>
            {entry.kind==="matrix"?<>
              <label>{t("Coordinate matrix path","坐标矩阵字段")}<input maxLength={160} required value={entry.keyAxis} onChange={event=>change(entry.key,{keyAxis:event.target.value})}/></label>
              <label>{t("Axis order","坐标轴顺序")}<select aria-label={t("Axis order","坐标轴顺序")} value={entry.flip?"yx":"xy"} onChange={event=>change(entry.key,{flip:event.target.value==="yx"})}>
                <option value="xy">x, y</option><option value="yx">y, x</option></select></label>
            </>:<>
              <label>{t("X coordinate path","X 坐标字段")}<input maxLength={160} required value={entry.x} onChange={event=>change(entry.key,{x:event.target.value})}/></label>
              <label>{t("Y coordinate path","Y 坐标字段")}<input maxLength={160} required value={entry.y} onChange={event=>change(entry.key,{y:event.target.value})}/></label>
            </>}
            <label>{t("Position ID path","位点 ID 字段")}<input maxLength={160} placeholder={t("AnnData obs index by default","默认 AnnData obs 索引")} value={entry.obs} onChange={event=>change(entry.key,{obs:event.target.value})}/></label>
          </div></details>
        </section>)}
      </fieldset>
      {working&&<TaskFeedback elapsed={elapsed} task={task}
        label={progress?t("Transferring files to this computer","正在向本机传输文件"):task?undefined:t("Waiting for local validation","等待本地验证")}
        value={progress?[progress.sent,progress.total]:undefined} unit={t("file transfer","文件传输")}/>}
      {error&&<p className="import-error" role="alert">{describe({code:error})}</p>}
      <div className="import-actions"><button type="button" disabled={working} className="btn secondary" onClick={onClose}>{t("Close","关闭")}</button>
        <button type="submit" disabled={working||!entries.length||!options} className="btn primary">{t("Validate and import","验证并导入")}</button></div>
    </form>
  </dialog>;
}
