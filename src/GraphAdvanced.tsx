import {useId,useLayoutEffect,useMemo,useRef,useState} from "react";
import type {GraphResult} from "./analysisApi";
import {useText} from "./i18n";
import {useModalityName,type Dataset} from "./datasets";
import {ScientificChart,Activate} from "./ScientificChart";
import {pickNearby,pickingRadius} from "./pointPicking";
import {useVisuals} from "./visualSettings";
import {Statistic} from "./AnalysisViews";
import {useRoi} from "./ROI";
import {gradient,ramps,type Ramp} from "./visualSettings";
import {saveCsv} from "./exportFiles";
import type {Slice} from "./data";
import {neighborhoodAgreement,type AgreementRange} from "./neighborhood";
import {localLayout,localSubgraph,MAX_LOCAL_NODES} from "./localGraph";
import {graphTones} from "./plotMotion";

export function useAgreement(a?:GraphResult,b?:GraphResult){
  return useMemo(()=>a&&b?neighborhoodAgreement(a,b):undefined,[a,b]);
}
export function useAgreementLabels(mode:AgreementRange, low:number, high:number){
  const t=useText();
  const names={
    fixed:t("Fixed Jaccard (0–1)","固定 Jaccard（0–1）"),
    data:t("Jaccard · current graph pair range","Jaccard · 当前图对范围"),
    manual:t("Jaccard · manual clipping","Jaccard · 手动截断"),
    quantile:t("Within-pair percentile · ties share color","图对内百分位 · 并列同色"),
  };
  return {label:names[mode],ends:(mode==="quantile"?["0%","100%"]:
    [String(+low.toFixed(4)),String(+high.toFixed(4))]) as [string,string]};
}
export function AgreementLegend({label,ends,ramp}:{label:string;ends:[string,string];ramp:Ramp}){
  const t=useText();
  return <div className="legend"><span>{label}</span><div><small>{ends[0]}</small><i style={{background:gradient(ramp)}}/><small>{ends[1]}</small></div>
    <small>{t("Gray = unavailable","灰色 = 无数据")}</small></div>;
}
export function AgreementControls({mode,setMode,range,setRange,show,setShow,ramp,setRamp}:{mode:AgreementRange;setMode:(mode:AgreementRange)=>void;
  range:[number,number];setRange:(range:[number,number])=>void;show:boolean;setShow:(show:boolean)=>void;ramp:Ramp;setRamp:(ramp:Ramp)=>void}){
  const t=useText();
  const [error,setError]=useState(false);
  return <div className="agreement-controls">
    <label>{t("Jaccard mapping","Jaccard 映射")}<select className="select-feature" value={mode} onChange={event=>{setMode(event.target.value as AgreementRange);setError(false);}}>
      <option value="fixed">{t("Fixed 0–1","固定 0–1")}</option>
      <option value="data">{t("Current data range","当前数据范围")}</option>
      <option value="manual">{t("Manual range","手动范围")}</option>
      <option value="quantile">{t("Within-pair percentile","图对内百分位")}</option>
    </select></label>
    {mode==="manual"&&<form onSubmit={event=>{
      event.preventDefault();
      const fields=new FormData(event.currentTarget), low=Number(fields.get("low")), high=Number(fields.get("high"));
      const valid=0<=low&&low<high&&high<=1;
      setError(!valid);
      if(valid)setRange([low,high]);
    }}>
      <label>{t("Display minimum","显示最小值")}<input name="low" type="number" min="0" max="1" step="any" required defaultValue={range[0]}/></label>
      <label>{t("Display maximum","显示最大值")}<input name="high" type="number" min="0" max="1" step="any" required defaultValue={range[1]}/></label>
      <button type="submit" className="text-link">{t("Apply range","应用范围")}</button>
      {error&&<small role="alert">{t("Enter 0 ≤ minimum < maximum ≤ 1.","请输入 0 ≤ 最小值 < 最大值 ≤ 1。")}</small>}
    </form>}
    <label>{t("Agreement palette","一致性配色")}<select className="select-feature" value={ramp}
      onChange={event=>setRamp(event.target.value as Ramp)}>
      {Object.keys(ramps).map(ramp=><option key={ramp}>{ramp}</option>)}
    </select></label>
    <label className="analysis-check"><input type="checkbox" checked={show} onChange={event=>setShow(event.target.checked)}/>
      {t("Show local edges","显示局部连边")}</label>
  </div>;
}
export function AgreementStats({a,b,values,dataset,data,labels,bin,selectBin}:{a:GraphResult;b:GraphResult;values:(number|null)[];
  dataset:Dataset;data:Slice;labels?:number[];bin:number|null;selectBin:(bin:number|null)=>void}){
  const t=useText(),roi=useRoi();
  const sorted=useMemo(()=>values.filter(v=>v!==null).sort((x,y)=>x-y),[values]);
  const stats=values.reduce((bins,v)=>{if(v!==null)bins[Math.min(9,Math.floor(v*10))]++;return bins;},Array<number>(10).fill(0));
  const top=Math.max(1,...stats);
  const mean=(list:(number|null)[])=>{
    const usable=list.filter(v=>v!==null);
    return usable.length?(usable.reduce((sum,x)=>sum+x,0)/usable.length).toFixed(3):"—";
  };
  const q=(fraction:number)=>sorted[Math.round((sorted.length-1)*fraction)]?.toFixed(3)??"—";
  return <section className="analysis-summary">
    <div className="kicker">{t("Neighborhood agreement","邻域一致性")}</div>
    <Statistic label={t("Minimum · maximum","最小值 · 最大值")} value={q(0)+" · "+q(1)}/>
    <Statistic label={t("Mean · median","均值 · 中位数")} value={mean(sorted)+" · "+q(.5)}/>
    <Statistic label={t("10th / 90th percentiles","第 10 / 90 百分位数")} value={q(.1)+" / "+q(.9)}/>
    <Statistic label={t("First / third quartiles","第一 / 第三四分位数")} value={q(.25)+" / "+q(.75)}/>
    <Statistic label={t("Zero scores","零值比例")} value={sorted.length?(100*sorted.filter(value=>value===0).length/sorted.length).toFixed(1)+"%":"—"}/>
    <Statistic label={t("Valid positions","有效位点")} value={sorted.length.toLocaleString()}/>
    {roi?.selected.size?<Statistic label={t("ROI mean","选区均值")} value={mean(values.filter((_,i)=>roi.selected.has(data.spots[i][0])))}/>:null}
    {labels&&[...new Set(labels)].sort((x,y)=>x-y).map(label=><Statistic key={label} label={t("Cluster ","簇 ")+(label+1)}
      value={mean(values.filter((_,i)=>labels[i]===label))}/>)}
    <svg viewBox="0 0 188 54" className="agreement-histogram" role="group" aria-label={t("Jaccard histogram","Jaccard 直方图")}>
      {stats.map((n,i)=>n>0&&<Activate key={i} label={`${i/10}–${(i+1)/10} · ${n}`} selected={bin===i}
        action={()=>selectBin(bin===i?null:i)}>
        <rect x={i*18+4} y="3" width="15" height="37" fill="transparent"/>
        <rect x={i*18+4} y={40-36*n/top} width="15" height={36*n/top} fill={bin===i?"#175da2":"#5487bc"}/>
      </Activate>)}
      <text x="3" y="52">0</text><text x="176" y="52">1</text>
    </svg>
    {bin!==null&&<button className="text-link" onClick={()=>selectBin(null)}>{t("Clear histogram highlight","清除直方图高亮")} · {stats[bin].toLocaleString()}</button>}
    <small>{t("Similarity of outgoing neighbor sets. This does not measure model accuracy.","衡量出邻居集合相似度，与模型准确率无关。")}</small>
    <button className="text-link" onClick={()=>saveCsv(dataset.id+"-agreement",["dataset","position","x","y","graph_a","graph_b","k_a","k_b","jaccard"],
      data.spots.map(([id,x,y],i)=>[dataset.id,id,x,y,a.configuration.modality,b.configuration.modality,a.configuration.k,b.configuration.k,values[i]]))}>
      {t("Export agreement CSV","导出一致性 CSV")}</button>
  </section>;
}

export function NetworkView({a,b,comparing,selected,select,clear,dataset,data}:{a?:GraphResult;b?:GraphResult;comparing:boolean;selected:number|null;
  select:(i:number)=>void;clear:()=>void;dataset:Dataset;data:Slice}){
  const t=useText(),name=useModalityName(dataset);
  const {settings}=useVisuals();
  const [zoom,setZoom]=useState(1),[pan,setPan]=useState([0,0]);
  const [layout,setLayout]=useState<"force"|"radial">("force");
  const [secondOrder,setSecondOrder]=useState(false);
  const [distanceWidth,setDistanceWidth]=useState(false);
  const [degreeSize,setDegreeSize]=useState(false);
  const [hover,setHover]=useState<number|null>(null);
  const marker=useId();
  const root=selected??0;
  const graph=useMemo(()=>a&&(!comparing||b)?localSubgraph(a,b,root,secondOrder):undefined,[a,b,root,secondOrder,comparing]);
  const previous=useRef<{root:number;layout:typeof layout;points:Map<number,[number,number]>}|undefined>(undefined);
  const positions=useMemo(()=>graph?localLayout(graph,layout,
    previous.current?.root===root&&previous.current.layout===layout?previous.current.points:undefined):undefined,[graph,layout,root]);
  useLayoutEffect(()=>{
    if(positions)previous.current={root,layout,points:positions};
  },[positions,root,layout]);
  const focused=hover!==null&&positions?.has(hover)?hover:root;
  const incoming=graph?.edges.filter(edge=>edge.to===focused).length??0;
  const outgoing=graph?.edges.filter(edge=>edge.from===focused).length??0;
  const degrees=useMemo(()=>{
    const totals=new Map<number,number>();
    for(const edge of graph?.edges??[])for(const node of [edge.from,edge.to])totals.set(node,(totals.get(node)??0)+1);
    return totals;
  },[graph]);
  const maxDistance=Math.max(0,...(graph?.edges.map(edge=>edge.distanceA??0)??[]));
  const edgeColor=(tone:keyof typeof graphTones)=>comparing?graphTones[tone]:"#0e7490";
  const linkKeys=new Set(graph?.edges.map(edge=>`${edge.from}:${edge.to}`));
  const radius=(node:number)=>node===root?10:degreeSize?Math.min(9,3+Math.sqrt(degrees.get(node)??0)):graph?.first.has(node)?5:3.6;
  function networkPick(group:SVGGElement,x:number,y:number){
    const matrix=group.getScreenCTM();
    if(!matrix||!positions)return undefined;
    const point=new DOMPoint(x,y).matrixTransform(matrix.inverse()),scale=Math.hypot(matrix.a,matrix.b);
    const gap=(node:number)=>Math.hypot(point.x-positions!.get(node)![0],point.y-positions!.get(node)![1])*scale;
    const direct=[...positions.keys()].filter(node=>gap(node)<=radius(node)*scale);
    if(direct.length)return pickNearby(direct,gap,Infinity,Infinity);
    if(!settings.smartPicking)return undefined;
    return pickNearby(positions.keys(),node=>Math.max(0,gap(node)-radius(node)*scale),0,
      pickingRadius(3,12,true)-3,hover??undefined);
  }
  return <ScientificChart title={t("Network view","网络拓扑视图")+(a?" · "+name(a.configuration.modality):"")+
    (b?" / "+name(b.configuration.modality):"")+(a?" · K = "+a.configuration.k:"")} width={630} height={444}
    description={t("Directed edges come from the selected graphs. Layout coordinates represent topology, not tissue positions.",
      "有向边来自所选图。布局坐标仅代表拓扑，不代表组织位置。")}
    actions={<><select aria-label={t("Network layout","网络布局")} value={layout} onChange={event=>setLayout(event.target.value as typeof layout)}>
      <option value="force">{t("Force-directed","力导向")}</option><option value="radial">{t("Radial","径向")}</option>
    </select><label className="analysis-check"><input type="checkbox" checked={secondOrder} onChange={event=>setSecondOrder(event.target.checked)}/>
      {t("Second hop","二阶邻域")}</label>
      {!comparing&&<label className="analysis-check"><input type="checkbox" checked={distanceWidth} onChange={event=>setDistanceWidth(event.target.checked)}/>
        {t("Distance width","按距离调整线宽")}</label>}
      <label className="analysis-check" title={t("Node size represents local in-degree plus out-degree.","节点大小表示子图入度与出度之和。")}>
        <input type="checkbox" checked={degreeSize} onChange={event=>setDegreeSize(event.target.checked)}/>{t("Size by degree","按度数调整大小")}</label>
      <button onClick={()=>setZoom(Math.max(.6,zoom/1.2))}>−</button><button onClick={()=>setZoom(Math.min(3,zoom*1.2))}>+</button>
      {([["←",-30,0],["↑",0,-30],["↓",0,30],["→",30,0]] as const).map(([icon,x,y])=><button key={icon} onClick={()=>setPan([pan[0]+x,pan[1]+y])}>{icon}</button>)}
      <button onClick={()=>{setZoom(1);setPan([0,0]);}}>{t("Reset","复位")}</button></>}>
    <defs>{(["a","shared","b"] as const).map(tone=><marker key={tone} id={marker+tone}
      markerWidth="7" markerHeight="7" refX="6" refY="3.5" orient="auto" markerUnits="userSpaceOnUse" viewBox="0 0 7 7">
      <path d="M0,0 L7,3.5 L0,7 Z" fill={edgeColor(tone)}/>
    </marker>)}</defs>
    <g data-network-canvas="" data-candidate={hover===null?undefined:data.spots[hover][0]}
      transform={`translate(${315+pan[0]} ${210+pan[1]}) scale(${zoom})`}
      onPointerMove={event=>setHover(networkPick(event.currentTarget,event.clientX,event.clientY)??null)}
      onPointerLeave={()=>setHover(null)}
      onClickCapture={event=>{
        if(!event.detail)return;
        event.stopPropagation();
        const node=networkPick(event.currentTarget,event.clientX,event.clientY);
        if(node!==undefined){setHover(null);select(node);}
        else clear();
      }}>
      <rect x={(-315-pan[0])/zoom} y={(-210-pan[1])/zoom} width={630/zoom} height={444/zoom} fill="transparent"/>
      {graph&&positions&&graph.edges.map(({from,to,tone,distanceA,distanceB})=>{
        const [x,y]=positions.get(from)!,[u,v]=positions.get(to)!;
        const d=Math.max(1,Math.hypot(u-x,v-y)),dx=(u-x)/d,dy=(v-y)/d;
        const bend=linkKeys.has(`${to}:${from}`)?Math.min(9,d*.24):0;
        const start=from===root?10:5,end=to===root?13:7,trim=Math.min(1,.8*d/(start+end));
        const highlighted=hover===from||hover===to;
        const width=distanceWidth&&!comparing?1+1.8*(1-(distanceA??maxDistance)/(maxDistance||1)):highlighted?2:1.2;
        return <path key={`${from}:${to}`} data-edge-from={from} data-edge-to={to} data-edge-tone={tone}
          d={`M ${x+dx*start*trim} ${y+dy*start*trim} Q ${(x+u)/2-dy*bend} ${(y+v)/2+dx*bend} ${u-dx*end*trim} ${v-dy*end*trim}`}
          fill="none" stroke={edgeColor(tone)} strokeWidth={width} opacity={hover!==null?(highlighted?.94:.14):.66}
          markerEnd={`url(#${marker+tone})`}>
          <title>{data.spots[from][0]} → {data.spots[to][0]}{distanceA!==undefined?` · A d=${distanceA.toPrecision(4)}`:""}{distanceB!==undefined?` · B d=${distanceB.toPrecision(4)}`:""}</title>
        </path>;
      })}
      {positions&&[...positions].map(([node,[x,y]])=><g key={node} data-network-node={node}
        onFocus={()=>setHover(node)} onBlur={()=>setHover(null)}>
        <Activate label={data.spots[node][0]} action={()=>{setHover(null);select(node);}}>
          <circle cx={x} cy={y} r={radius(node)}
            fill={node===root?"#2563eb":hover===node?"#0891b2":graph?.first.has(node)?"#82b4cb":"#a4a9b7"} stroke="#f8fafc" strokeWidth="1.3"/>
        </Activate>
      </g>)}
    </g>
    {graph?<text x="16" y="21" fontSize="12" fill="inherit">{data.spots[focused][0]} · {t("Subgraph degree","子图度数")} ↓{incoming} ↑{outgoing}</text>:
      <text x="16" y="21" fontSize="12" fill="inherit">{t("Waiting for graph data","等待图数据")}</text>}
    {graph&&<text x="16" y="432" fontSize="12" fill="inherit">{graph.nodes.length} {t("nodes","节点")} · {graph.edges.length} {t("directed edges","有向边")}
      {graph.omitted>0?` · ${graph.omitted} ${t("omitted","个节点未显示")} (${t("limit","上限")} ${MAX_LOCAL_NODES})`:""}
      {selected===null?" · "+t("Preview · select a spot to synchronize","预览 · 选择位点后同步"):""}</text>}
    {comparing&&<g data-legend="true">{(["a","shared","b"] as const).map((tone,i)=><text key={tone}
      x={392+72*i} y="22" fontSize="11" fill={edgeColor(tone)}>{[t("A only","仅 A"),t("Shared","共同"),t("B only","仅 B")][i]}</text>)}</g>}
    {distanceWidth&&!comparing&&<text x="363" y="22" fontSize="11" fill="inherit" data-legend="true">{t("Shorter distance → wider edge","距离越短 → 线条越粗")}</text>}
  </ScientificChart>;
}
