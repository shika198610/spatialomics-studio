import {createContext,useContext,useEffect,useState,type ReactNode} from "react";
import {Moon,Sun,Monitor,SlidersHorizontal} from "lucide-react";
import {useText} from "./i18n";
import viridis from "./viridis.json";
import {clusterColorById} from "./clusterColors";

export const ramps={
  Viridis:viridis,
  Cividis:["00224e","19366d","434e6c","62636f","7d7c78","9b9475","bdae6c","dfca56","fee838"],
  Plasma:["0d0887","4903a0","7e03a8","aa2395","cc4778","e66c5c","f89540","fdc527","f0f921"],
  Magma:["000004","1c1044","4f127b","812581","b73779","e75263","fc8961","fec287","fcfdbf"],
  Inferno:["000004","200c4a","57106e","8a226a","bc3754","e45b30","f98e09","f9c932","fcffa4"],
};
export type Ramp=keyof typeof ramps;
export const gradient=(ramp:Ramp)=>"linear-gradient(90deg,"+ramps[ramp].map(c=>"#"+c).join(",")+")";
export function swatch(ramp:Ramp, proportion:number){
  const raw=ramps[ramp],f=Math.max(0,Math.min(1,proportion))*(raw.length-1),i=Math.floor(f);
  return "rgb("+[0,2,4].map(offset=>Math.round(parseInt(raw[i].slice(offset,offset+2),16)*(1-f+i)+
    parseInt(raw[Math.min(i+1,raw.length-1)].slice(offset,offset+2),16)*(f-i))).join(",")+")";
}
export const colorTables=Object.fromEntries((Object.keys(ramps) as Ramp[]).map(ramp=>[ramp,Array.from({length:256},(_,i)=>swatch(ramp,i/255))])) as Record<Ramp,string[]>;
const alternate=["#4477aa","#ee6677","#228833","#ccbb44","#66ccee","#aa3377","#777777","#b35900","#009e91","#785ef0","#d4a2c6","#5b502d","#97bc61","#4d5666","#cc5262"];
export const alternateCluster=(index:number)=>alternate[index%alternate.length]??clusterColorById(index);
type Preferences={theme:"light"|"dark"|"system"; ramp:Ramp; categorical:"standard"|"contrast"; grid:boolean; axes:boolean; legend:boolean;
  density:"compact"|"comfortable"|"spacious";smartPicking:boolean};
const defaults:Preferences={theme:"light",ramp:"Viridis",categorical:"standard",grid:false,axes:true,legend:true,
  density:"comfortable",smartPicking:true};
const PreferencesContext=createContext({settings:defaults,update:(_value:Partial<Preferences>)=>{},reset:()=>{}});
export const useVisuals=()=>useContext(PreferencesContext);

export function VisualProvider({children}:{children:ReactNode}){
  const [settings,setSettings]=useState<Preferences>(()=>{
    try{return {...defaults,...JSON.parse(localStorage.getItem("studio-visuals")??"{}")};}catch{return defaults;}
  });
  useEffect(()=>{
    const media=matchMedia("(prefers-color-scheme: dark)");
    const apply=()=>{document.documentElement.dataset.theme=settings.theme==="system"?(media.matches?"dark":"light"):settings.theme;};
    document.documentElement.dataset.density=settings.density;
    apply();media.addEventListener("change",apply);
    try{localStorage.setItem("studio-visuals",JSON.stringify(settings));}catch{}
    return ()=>media.removeEventListener("change",apply);
  },[settings]);
  return <PreferencesContext.Provider value={{settings,update:value=>setSettings(current=>({...current,...value})),
    reset:()=>setSettings({...defaults,theme:settings.theme,density:settings.density,smartPicking:settings.smartPicking})}}>{children}</PreferencesContext.Provider>;
}

export function InterfaceSettings(){
  const {settings,update}=useVisuals(),t=useText();
  return <details className="tool-disclosure interface-settings">
    <summary className="icon-btn" aria-label={t("Interface settings","界面设置")} title={t("Interface settings","界面设置")}>
      <SlidersHorizontal size={17}/>
    </summary>
    <div className="tool-pop">
      <label>{t("Interface density","界面密度")}
        <select className="select-feature" value={settings.density} onChange={e=>update({density:e.target.value as Preferences["density"]})}>
          <option value="compact">{t("Compact","紧凑")}</option>
          <option value="comfortable">{t("Comfortable","舒适")}</option>
          <option value="spacious">{t("Spacious","宽松")}</option>
        </select>
      </label>
      <label className="analysis-check"><input type="checkbox" checked={settings.smartPicking}
        onChange={e=>update({smartPicking:e.target.checked})}/>{t("Smart Point Picking","智能位点捕捉")}</label>
    </div>
  </details>;
}

export function ThemeControl(){
  const {settings,update}=useVisuals(),t=useText();
  const next=settings.theme==="light"?"dark":settings.theme==="dark"?"system":"light";
  const names={light:t("Light theme","浅色"),dark:t("Dark theme","深色"),system:t("System theme","跟随系统")};
  const Icon=settings.theme==="light"?Sun:settings.theme==="dark"?Moon:Monitor;
  return <button className="icon-btn" title={names[next]} aria-label={names[next]} onClick={()=>update({theme:next})}><Icon size={16}/></button>;
}

export function VisualSettings(){
  const {settings,update,reset}=useVisuals(),t=useText();
  return <div className="visual-settings">
    <label>{t("Color scale","色阶")}<select className="select-feature" value={settings.ramp}
      onChange={e=>update({ramp:e.target.value as Ramp})}>{Object.keys(ramps).map(r=><option key={r}>{r}</option>)}</select></label>
    <div className="ramp-sample" style={{background:gradient(settings.ramp)}}/>
    <label>{t("Cluster palette","聚类色板")}<select className="select-feature" value={settings.categorical}
      onChange={e=>update({categorical:e.target.value as Preferences["categorical"]})}>
      <option value="standard">{t("Studio","平台色板")}</option><option value="contrast">{t("Contrast","区分色板")}</option></select></label>
    {([["grid",t("Grid","网格")],["axes",t("Axes","坐标轴")],["legend",t("Legends","图例")]] as const).map(([key,label])=>
      <label className="analysis-check" key={key}><input type="checkbox" checked={settings[key]} onChange={e=>update({[key]:e.target.checked})}/>{label}</label>)}
    <button className="btn secondary" type="button" onClick={reset}>{t("Reset display defaults","恢复显示默认值")}</button>
  </div>;
}
