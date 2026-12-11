import {CircleHelp,SlidersHorizontal} from "lucide-react";
import {useId,type ReactNode} from "react";
import {useText} from "./i18n";
import {ModuleHelp} from "./Guide";
import type {GuideModule} from "./guideContent";
import {VisualSettings} from "./visualSettings";

export function WorkspaceToolbar({module,value,change,views,label,layout,display,children,downloads}:{
  module:GuideModule;value:string;change:(view:string)=>void;views:readonly (readonly [string,string,boolean?])[];
  label?:string;layout?:ReactNode;display?:ReactNode;children?:ReactNode;downloads?:ReactNode;
}){
  const t=useText();
  return <div className="view-toolbar workspace-toolbar" role="group" aria-label={t("Workspace toolbar","工作台工具栏")}>
    <label className="view-choice" data-guide="view"><span>{t("Chart view","图表视图")}</span>
      <select className="select-feature" aria-label={label} value={value} onChange={event=>change(event.target.value)}>
        {views.map(([id,title,disabled])=><option key={id} value={id} disabled={disabled}>{title}</option>)}
      </select>
    </label>
    {layout}
    <div className="workspace-tools">
      <details className="tool-disclosure">
        <summary className="btn secondary"><SlidersHorizontal size={14}/>{t("Display settings","显示设置")}</summary>
        <div className="tool-pop display-pop">{display}<VisualSettings/></div>
      </details>
      {downloads&&<details className="tool-disclosure" data-guide="data-export">
        <summary className="btn secondary">{t("Export data","导出数据")}</summary>
        <div className="tool-pop">{downloads}</div>
      </details>}
      <ModuleHelp module={module}/>
    </div>
    {children&&<div className="workspace-view-extras">{children}</div>}
  </div>;
}

export function InfoTip({label,children}:{label:string;children:ReactNode}){
  const id=useId(),t=useText();
  return <span className="info-tip" role="note" tabIndex={0}
    aria-label={t("About ","关于 ")+label} aria-describedby={id}>
    <CircleHelp size={13} aria-hidden="true"/>
    <span className="info-tip-content" id={id} role="tooltip">{children}</span>
  </span>;
}

export function EmptyAnalysis({title,details,children}:{title:string;details?:string;children?:ReactNode}){
  return <div className="chart-empty empty-analysis" role="status"><div><b>{title}</b>
    {details&&<p>{details}</p>}{children&&<div className="empty-actions">{children}</div>}</div></div>;
}
