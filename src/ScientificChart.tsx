import {useRef,type ReactNode} from "react";
import {ExportButton,figureSvg,xml} from "./PublicationExport";
import {InfoTip} from "./WorkspaceToolbar";

export function ScientificChart({title,description,width,height,children,actions}:{title:string;description?:string;width:number;height:number;
  children:ReactNode;actions?:ReactNode}){
  const chart=useRef<SVGSVGElement>(null);
  return <section className="scientific-chart">
    <div className="plot-header"><b>{title}</b><div className="chart-actions">
      {description&&<InfoTip label={title}>{description}</InfoTip>}{actions}<ExportButton name={title} figure={options=>{
      if(!chart.current) throw Error("Chart is unavailable.");
      const copy=chart.current.cloneNode(true) as SVGSVGElement;
      const titleHeight=options.title?options.font*2:12;
      for(const [key,value] of Object.entries({xmlns:"http://www.w3.org/2000/svg",x:16,y:titleHeight,
        width:options.width-32,height:options.height-titleHeight-16,fill:"inherit"})) copy.setAttribute(key,String(value));
      copy.querySelectorAll("[font-size]").forEach(item=>{
        const base=Number(item.getAttribute("font-size"));
        if(Number.isFinite(base)&&base>0)item.setAttribute("font-size",String(base*options.font/24));
      });
      if(!options.legend) copy.querySelectorAll("[data-legend]").forEach(item=>item.remove());
      if(!options.axes) copy.querySelectorAll("[data-axis]").forEach(item=>item.remove());
      const serialized=new XMLSerializer().serializeToString(copy);
      return figureSvg(options,(options.title?`<text x="20" y="${options.font*1.5}" font-weight="600">${xml(title)}</text>`:"")+serialized);
    }}/></div></div>
    <div className="chart-body"><svg ref={chart} viewBox={`0 0 ${width} ${height}`} aria-label={title} role="group">{children}</svg></div>
    {description&&<div className="chart-description">{description}</div>}
  </section>;
}

export function Activate({label,action,children,selected}:{label:string;action:()=>void;children:ReactNode;selected?:boolean}){
  return <g tabIndex={0} role="button" className="chart-mark" aria-label={label} aria-pressed={selected} onClick={action}
    onKeyDown={event=>{if(event.key==="Enter"||event.key===" "){event.preventDefault();action();}}}>
    <title>{label}</title>{children}
  </g>;
}
