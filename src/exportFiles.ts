export function saveBlob(name:string,blob:Blob){
  const href=URL.createObjectURL(blob);
  const link=document.createElement("a");
  link.href=href;link.download=name.replace(/[<>:"/\\|?*]/g,"-");link.click();
  const type=name.split(".").at(-1);
  if(type==="csv"||type==="json"){guideAction(type+"-exported");guideAction("export-ready");}
  if(type==="svg"||type==="png"||type==="pdf")guideAction("figure-exported");
  window.setTimeout(()=>URL.revokeObjectURL(href),1000);
}
export function saveJson(name:string,value:unknown){
  saveBlob(name+".json",new Blob([JSON.stringify(value,null,2)],{type:"application/json"}));
}
export function saveCsv(name:string,headers:string[],rows:(string|number|null|undefined)[][]){
  const escape=(v:string|number|null|undefined)=>{
    const value=v==null?"":String(v);
    return /[",\n\r]/.test(value)?'"'+value.replaceAll('"','""')+'"':value;
  };
  saveBlob(name+".csv",new Blob(["\ufeff",[headers,...rows].map(row=>row.map(escape).join(",")).join("\r\n")],{type:"text/csv;charset=utf-8"}));
}
import {guideAction} from "./Guide";

