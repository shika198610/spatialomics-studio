import {useEffect,useRef,useState} from "react";
import {History,Star} from "lucide-react";
import {type AnalysisRecord,historyAll,historyPut,historyRemove} from "./history";
import {request,type Result} from "./analysisApi";
import {useText} from "./i18n";
import type {Dataset} from "./datasets";
import type {Slice} from "./data";
import {saveJson} from "./exportFiles";
import {guideAction} from "./Guide";

export function AnalysisHistory({dataset,data,restore,compare,storageFailure,startAnalysis}:{dataset:Dataset;data:Slice;
  restore:(record:AnalysisRecord)=>void;compare:(record:AnalysisRecord)=>void;storageFailure:boolean;startAnalysis:()=>void}){
  const t=useText(),modal=useRef<HTMLDialogElement>(null);
  const [open,setOpen]=useState(false),[entries,setEntries]=useState<AnalysisRecord[]>([]),[query,setQuery]=useState("");
  const [version,setVersion]=useState<Result<unknown>["dataset_info"]>(),[error,setError]=useState<string>();
  const [revision,setRevision]=useState<string>();
  async function refresh(){
    const items=await historyAll();
    setEntries(items.filter(record=>record.dataset===dataset.id).sort((a,b)=>Number(b.favorite)-Number(a.favorite)||b.created.localeCompare(a.created)));
  }
  useEffect(()=>{
    if(!open)return;
    const dialog=modal.current!,controller=new AbortController();
    dialog.showModal();setError(undefined);setVersion(undefined);setRevision(undefined);
    refresh().catch(()=>setError("storage"));
    request<Result<unknown>["dataset_info"]>(`datasets/${dataset.id}/metadata`,controller.signal)
      .then(setVersion).catch(()=>{if(!controller.signal.aborted)setError("version");});
    request<{engine_revision:string}>("health",controller.signal).then(status=>setRevision(status.engine_revision)).catch(()=>{});
    return ()=>{dialog.close();controller.abort();};
  },[open,dataset.id]);
  const same=(record:AnalysisRecord)=>{
    const source=record.result.dataset_info;
    return !!version&&!!source&&source.spatial_version===version.spatial_version&&
      JSON.stringify(Object.entries(source.source_sha256).sort())===JSON.stringify(Object.entries(version.source_sha256).sort())&&
      record.result.positions.length===data.spots.length&&record.result.positions.every((id,i)=>data.spots[i][0]===id);
  };
  function update(record:AnalysisRecord,patch:Partial<AnalysisRecord>){
    historyPut({...record,...patch}).then(()=>{
      if(patch.name?.trim())guideAction("history-named");
      return refresh();
    }).catch(()=>setError("storage"));
  }
  return <><button className="icon-btn" title={t("Analysis history","分析历史")} aria-label={t("Analysis history","分析历史")} onClick={()=>setOpen(true)}><History size={16}/></button>
    {open&&<dialog ref={modal} className="import-dialog history-dialog" aria-label={t("Analysis history","分析历史")}
      onCancel={e=>{e.preventDefault();setOpen(false);}}>
      <div className="import-head"><h2>{t("Analysis history","分析历史")}</h2><button className="btn secondary" onClick={()=>setOpen(false)}>{t("Close","关闭")}</button></div>
      <div className="history-body">
        <input className="select-feature" type="search" value={query} aria-label={t("Search history","搜索历史")}
          placeholder={t("Search name, notes, or parameters","搜索名称、备注或参数")} onChange={e=>setQuery(e.target.value)}/>
        {(error||storageFailure)&&<p role="status">{error==="version"?t("Connect to the local service to verify the data version.","请连接本地服务以核验数据版本。"):
          t("Browser storage could not save or retrieve records.","浏览器无法保存或读取历史记录。")}</p>}
        {entries.length===0&&<p>{t("Completed analyses will appear here.","已完成的分析将显示在这里。")}{" "}
          <button className="text-link" onClick={()=>{setOpen(false);startAnalysis();}}>{t("Start clustering","开始聚类")}</button></p>}
        {entries.filter(record=>[record.name,record.note,record.kind,JSON.stringify(record.result.configuration)].join(" ").toLowerCase().includes(query.trim().toLowerCase())).map(record=>{
          const config=record.result.configuration as Record<string,unknown>;
          return <article className="history-record" key={record.id}>
            <div className="history-record-title">
              <input className="select-feature" aria-label={t("Analysis name","分析名称")} defaultValue={record.name} maxLength={80}
                placeholder={[record.kind,config.modality,config.algorithm,config.clusters&&"#"+config.clusters].filter(Boolean).join(" · ")}
                onBlur={e=>e.target.value!==record.name&&update(record,{name:e.target.value})}/>
              <button className="icon-btn" aria-label={t("Star result","收藏结果")} aria-pressed={record.favorite}
                onClick={()=>update(record,{favorite:!record.favorite})}><Star size={15} fill={record.favorite?"currentColor":"none"}/></button>
            </div>
            <small>{new Date(record.created).toLocaleString()} · {(record.result.compute_ms/1000).toFixed(2)} s · {record.result.positions.length.toLocaleString()} {t("positions","位点")}</small>
            <textarea defaultValue={record.note} placeholder={t("Analysis notes","分析备注")} aria-label={t("Analysis notes","分析备注")} maxLength={500}
              onBlur={e=>e.target.value!==record.note&&update(record,{note:e.target.value})}/>
            {version&&!same(record)&&<p>{t("Data release or position mapping has changed.","数据版本或位点映射已变更。")}</p>}
            {revision&&revision!==record.result.engine_revision&&<p>{t("Saved with a different analysis engine version.","此结果使用另一版本的分析引擎。")}</p>}
            <div className="export-data">
              <button className="btn secondary" disabled={!same(record)}
                onClick={()=>{restore(record);setOpen(false);guideAction("history-restored");}}>{t("Restore result","恢复结果")}</button>
              <button className="btn secondary" disabled={!same(record)||!["clustering","compare"].includes(record.kind)}
                onClick={()=>{compare(record);setOpen(false);guideAction("history-compare");}}>{t("Add to Compare","加入比较")}</button>
              <button className="text-link" onClick={()=>saveJson(record.name||record.id,{id:record.id,kind:record.kind,dataset:record.dataset,
                created:record.created,notes:record.note,configuration:record.result.configuration,dataset_info:record.result.dataset_info,
                engine_revision:record.result.engine_revision,positions:record.result.positions,compute_ms:record.result.compute_ms})}>JSON</button>
              <button className="text-link" onClick={()=>historyRemove(record.id).then(refresh).catch(()=>setError("storage"))}>{t("Delete","删除")}</button>
            </div>
          </article>;
        })}
      </div>
    </dialog>}
  </>;
}
