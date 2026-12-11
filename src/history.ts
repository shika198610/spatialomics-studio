import type {ClusterResult,Comparison,GraphResult,PrepSummary} from "./analysisApi";

export type StoredResult=ClusterResult|Comparison|GraphResult|PrepSummary;
export type RecordKind="clustering"|"compare"|"graph"|"preprocess";
export type AnalysisRecord={id:string;dataset:string;kind:RecordKind;created:string;name:string;note:string;favorite:boolean;result:StoredResult};
let database:Promise<IDBDatabase>|undefined;
function open(){
  database??=new Promise((resolve,reject)=>{
    const req=indexedDB.open("studio-analysis-history",1);
    req.onupgradeneeded=()=>req.result.createObjectStore("results",{keyPath:"id"});
    req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error);
  });
  return database;
}
async function transaction<T>(mode:IDBTransactionMode,run:(store:IDBObjectStore)=>IDBRequest<T>){
  const db=await open();
  return new Promise<T>((resolve,reject)=>{
    const tx=db.transaction("results",mode);
    const request=run(tx.objectStore("results"));
    tx.oncomplete=()=>resolve(request.result);
    tx.onabort=tx.onerror=()=>reject(tx.error);
  });
}
export const historyAll=()=>transaction("readonly",store=>store.getAll() as IDBRequest<AnalysisRecord[]>);
export const historyPut=(record:AnalysisRecord)=>transaction("readwrite",store=>store.put(record));
export const historyRemove=(id:string)=>transaction("readwrite",store=>store.delete(id));

export async function archive(kind:RecordKind,dataset:string,result:StoredResult){
  const fingerprint=JSON.stringify([kind,dataset,result.engine_revision,result.dataset_info.source_sha256,
    result.dataset_info.spatial_version,result.configuration]);
  const digest=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(fingerprint));
  const id=Array.from(new Uint8Array(digest),x=>x.toString(16).padStart(2,"0")).join("");
  const entries=await historyAll();
  if(entries.some(record=>record.id===id))return;
  const removable=entries.filter(record=>!record.favorite).sort((a,b)=>a.created.localeCompare(b.created));
  if(entries.length>=40&&!removable.length) throw Error("All stored results are starred.");
  for(const record of removable.slice(0,Math.max(0,entries.length-39))) await historyRemove(record.id);
  await historyPut({id,dataset,kind,created:new Date().toISOString(),name:"",note:"",favorite:false,result});
}
