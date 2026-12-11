import {useEffect,useId,useLayoutEffect,useMemo,useRef,useState} from "react";
import {Check,ChevronDown,Search} from "lucide-react";
import {request,useAutomaticCalculation,type ClusterResult,type Result} from "./analysisApi";
import type {Dataset} from "./datasets";
import {useModalityName} from "./datasets";
import type {Slice} from "./data";
import {useText} from "./i18n";
import {TaskFeedback,useElapsed} from "./TaskFeedback";
import {saveCsv} from "./exportFiles";
import {ScientificChart,Activate} from "./ScientificChart";
import {swatch,useVisuals} from "./visualSettings";
import {useRoi} from "./ROI";
import {guideAction} from "./Guide";
import {EmptyAnalysis,InfoTip} from "./WorkspaceToolbar";

type FeatureRow={column:number;id:string;name:string;inside:number|null;outside:number|null;delta:number|null;
  inside_detected?:number;outside_detected?:number;means:(number|null)[];detection:(number|null)[]};
type Summary=Result<{dataset:string;modality:string}> & {modality:string;groups:number[];target:number;features:FeatureRow[];
  eligible_features:number;source_features:number;minimum_detected:number};
export type SourceColumn={values:number[];column:number;name:string;id:string;modality:string};
export type FeatureView="heatmap"|"dot"|"ranking"|"violin"|"box";
type FeatureEntry={column:number;name:string;id:string};
type FeatureChoice=FeatureEntry & {modality:string};
type CatalogPage={total:number;offset:number;features:FeatureEntry[]};

export function useFeatureInspection(dataset:Dataset,data:Slice,result:ClusterResult|undefined,cluster:number|null,
  enabled:boolean,showDetails:boolean){
  const roi=useRoi();
  const [modality,setModality]=useState(dataset.modalities[0]),[limit,setLimit]=useState(20),[query,setQuery]=useState("");
  const [useRegion,setUseRegion]=useState(false);
  const [picked,setPicked]=useState<FeatureChoice|null>(null);
  const [mapFeature,setMapFeature]=useState(true);
  const region=useRegion?roi?.selection?.ids:undefined;
  const base={dataset:dataset.id,modality,limit,query:query.trim()};
  const active=cluster??0;
  const key=JSON.stringify([result?.configuration,result?.engine_revision,active,modality,limit,query,useRegion,region]);
  const summary=useAutomaticCalculation<Summary>(key,enabled&&!!result&&(!useRegion||!!region?.length),220,(signal,progress)=>
    request(region?"region":"features",signal,{...base,...(region?{region}:{labels:result!.labels,groups:result!.sizes.length,
      position_ids:result!.positions,cluster:active})},data,progress));
  const rank=summary.stale?undefined:summary.result?.value.features[0];
  const chosen=picked?.modality===modality?picked:rank?{modality,column:rank.column,name:rank.name,id:rank.id}:null;
  const column=useAutomaticCalculation<SourceColumn>(JSON.stringify([dataset.id,result?.dataset_info.source_sha256[modality],modality,chosen?.column]),
    enabled&&!!result&&!!chosen&&(showDetails||!!picked),80,
    (signal,progress)=>request("feature",signal,{dataset:dataset.id,modality:chosen!.modality,column:chosen!.column},data,progress));
  useEffect(()=>{
    if(enabled&&picked&&!column.stale&&column.result?.value.column===picked.column)guideAction("source-feature");
  },[enabled,picked,column.stale,column.result]);
  function choose(entry:FeatureEntry){
    setPicked({...entry,modality});
    setMapFeature(true);
  }
  function changeModality(next:string){
    setModality(next);
    setPicked(null);
    setQuery("");
    setMapFeature(true);
  }
  return {modality,changeModality,limit,setLimit,query,setQuery,useRegion,setUseRegion,chosen,choose,summary,column,
    mapFeature:mapFeature&&(showDetails||!!picked),setMapFeature};
}
export type Inspector = ReturnType<typeof useFeatureInspection>;

function SourceFeaturePicker({inspector,dataset}:{inspector:Inspector;dataset:Dataset}){
  const t=useText(),id=useId();
  const [open,setOpen]=useState(false),[term,setTerm]=useState(""),[offset,setOffset]=useState(0);
  const host=useRef<HTMLDivElement>(null),trigger=useRef<HTMLButtonElement>(null),input=useRef<HTMLInputElement>(null);
  const params={dataset:dataset.id,modality:inspector.modality,query:term.trim(),offset};
  const search=useAutomaticCalculation<CatalogPage>(JSON.stringify(params),open,180,
    (signal,progress)=>request("feature-search",signal,params,undefined,progress));
  const results=search.stale?undefined:search.result?.value;
  useLayoutEffect(()=>{if(open)input.current?.focus({preventScroll:true});},[open]);
  useEffect(()=>{
    if(!open)return;
    const closeOutside=(event:Event)=>{if(!host.current?.contains(event.target as Node))setOpen(false);};
    document.addEventListener("pointerdown",closeOutside);
    document.addEventListener("focusin",closeOutside);
    return ()=>{
      document.removeEventListener("pointerdown",closeOutside);
      document.removeEventListener("focusin",closeOutside);
    };
  },[open]);
  function choose(entry:FeatureEntry){
    inspector.choose(entry);
    setOpen(false);
    trigger.current?.focus({preventScroll:true});
  }
  return <div className="picker source-feature-picker" data-guide="feature-picker" ref={host} onKeyDown={event=>{
    if(open&&event.key==="Escape"){
      event.preventDefault();
      event.stopPropagation();
      setOpen(false);
      trigger.current?.focus({preventScroll:true});
    }
  }}>
    <button type="button" className="select-feature" ref={trigger} aria-controls={id} aria-expanded={open}
      aria-label={t("Choose source feature","选择源特征")} onClick={()=>setOpen(previous=>!previous)}>
      <span title={inspector.chosen?.name}>{inspector.chosen?.name??t("Choose a feature","选择特征")}</span><ChevronDown size={15}/>
    </button>
    <div id={id} className="picker-pop floating-surface" data-open={open} inert={!open} aria-hidden={!open}>
      <label><Search size={15}/><input value={term} ref={input} maxLength={120}
        aria-label={t("Search source features","搜索源特征")} placeholder={t("Search name or ID","搜索名称或 ID")}
        onChange={event=>{setTerm(event.target.value);setOffset(0);}}
        onKeyDown={event=>{
          if(event.key==="Enter"&&results?.features[0]){
            event.preventDefault();
            choose(results.features[0]);
          }
        }}/></label>
      <div>
        {search.error?<button type="button" onClick={search.retry}>{t("Search failed · Retry","搜索失败 · 重试")}</button>:
          !results?<p role="status">{t("Searching source matrix…","正在搜索源矩阵…")}</p>:
          !results.total?<p role="status">{t("No matching features","没有匹配特征")}</p>:
          results.features.map(entry=><button type="button" key={entry.column} onClick={()=>choose(entry)}
            aria-pressed={inspector.chosen?.column===entry.column}>
            <span><b>{entry.name}</b>{entry.id!==entry.name&&<small>{entry.id}</small>}</span>
            {inspector.chosen?.column===entry.column&&<Check size={14}/>}
          </button>)}
      </div>
      {results&&results.total>0&&<footer>
        <small>{results.offset+1}–{results.offset+results.features.length} / {results.total.toLocaleString()}</small>
        <button type="button" disabled={!offset} aria-label={t("Previous matches","上一页匹配项")}
          onClick={()=>{input.current?.focus();setOffset(Math.max(0,offset-30));}}>←</button>
        <button type="button" disabled={results.offset+results.features.length>=results.total}
          aria-label={t("More matches","下一页匹配项")} onClick={()=>{input.current?.focus();setOffset(offset+30);}}>→</button>
      </footer>}
    </div>
  </div>;
}

export function InspectorControls({inspector,dataset,cluster,result,onCluster}:{inspector:Inspector;dataset:Dataset;result:ClusterResult;
  cluster:number|null;onCluster:(cluster:number|null)=>void}){
  const t=useText(),name=useModalityName(dataset),roi=useRoi();
  const {summary,column}=inspector;
  const elapsed=useElapsed(summary.started??column.started);
  const ranking=!summary.stale?summary.result?.value:undefined;
  return <section className="analysis-summary feature-inspector">
    <div className="kicker">{t("Cluster Inspector","聚类特征检查器")}</div>
    <SourceFeaturePicker key={inspector.modality} inspector={inspector} dataset={dataset}/>
    <label className="feature-field">{t("Focus cluster","高亮聚类")}<select className="select-feature" value={cluster??""}
      onChange={e=>onCluster(e.target.value===""?null:Number(e.target.value))}>
      <option value="">{t("All clusters","全部聚类")}</option>
      {result.sizes.map((size,i)=><option key={i} value={i}>{t("Cluster ","簇 ")}{i+1} · {size}</option>)}
    </select></label>
    <label className="feature-field">{t("Feature modality","特征组学")}<select className="select-feature" value={inspector.modality}
      onChange={e=>inspector.changeModality(e.target.value)}>
      {dataset.modalities.map(m=><option key={m} value={m}>{name(m)}</option>)}</select></label>
    <label className="feature-field">{t("Top features","特征数量")}<select className="select-feature" value={inspector.limit} onChange={e=>inspector.setLimit(Number(e.target.value))}>
      {[10,20,50].map(n=><option key={n}>{n}</option>)}</select></label>
    <input className="select-feature" aria-label={t("Filter source features","筛选源矩阵特征")} placeholder={t("Filter ranking…","筛选排名…")}
      value={inspector.query} maxLength={120} onChange={e=>inspector.setQuery(e.target.value)}/>
    <label className="analysis-check"><input type="checkbox" checked={inspector.useRegion} disabled={!roi?.selection?.ids.length}
      onChange={e=>inspector.setUseRegion(e.target.checked)}/>{t("ROI vs. rest of slice","选区与切片其余位点")}</label>
    {(summary.started!==null||column.started!==null)&&<TaskFeedback task={summary.task??column.task} elapsed={elapsed} compact/>}
    {(summary.error||column.error)&&<div role="alert"><p>{t("Source feature analysis failed.","读取或统计源矩阵特征失败。")}</p>
      <button className="btn secondary" onClick={summary.error?summary.retry:column.retry}>{t("Retry","重试")}</button></div>}
    {ranking&&<><small>{ranking.eligible_features.toLocaleString()} / {ranking.source_features.toLocaleString()} {t("eligible source features","个源特征符合筛选条件")}</small>
      <small>{t("Published X; detected if X > 0. Descriptive only.","发布矩阵 X；检测阈值 X > 0。仅作描述。")}</small>
      <button className="text-link" onClick={()=>saveCsv(dataset.id+"-features",
        ["dataset","modality","rank","feature_id","feature","mean_inside","mean_outside","difference","detected_share_inside","detected_share_outside"],
        ranking.features.map((row,i)=>[dataset.id,ranking.modality,i+1,row.id,row.name,row.inside,row.outside,row.delta,row.inside_detected,row.outside_detected]))}>
        {t("Export feature statistics","导出特征统计")}</button>
      {ranking.features.length>0&&<button className="text-link" onClick={()=>inspector.choose(ranking.features[0])}>
        {t("Map highest-ranked feature","查看排名首位的空间分布")}</button>}
    </>}
    {inspector.chosen&&<label className="analysis-check"><input type="checkbox" checked={inspector.mapFeature}
      onChange={event=>{if(event.target.checked)inspector.choose(inspector.chosen!);else inspector.setMapFeature(false);}}/>
      {t("Show feature on spatial map","在空间图显示特征")}</label>}
  </section>;
}

const fmt=(n:number|null)=>n===null?"—":Number(n.toPrecision(4)).toString();
function percentile(sorted:number[],q:number){
  if(!sorted.length)return null;
  const i=q*(sorted.length-1),a=Math.floor(i),b=Math.ceil(i);
  return sorted[a]+(sorted[b]-sorted[a])*(i-a);
}

export function FeatureChart({inspector,kind,onCluster,result,openPicker}:{inspector:Inspector;kind:FeatureView;result:ClusterResult;
  onCluster:(cluster:number|null)=>void;openPicker:()=>void}){
  const t=useText(),{settings}=useVisuals(),selectedRoi=useRoi()?.selected;
  const response=inspector.summary.stale?undefined:inspector.summary.result?.value;
  const source=inspector.column.stale?undefined:inspector.column.result?.value;
  const [zscore,setZscore]=useState(false);
  const features=useMemo(()=>{
    if(!response)return [];
    if(!source||source.modality!==response.modality||kind==="box"||kind==="violin"||
      response.features.some(feature=>feature.column===source.column))return response.features;
    const sums=response.groups.map(()=>0),positives=response.groups.map(()=>0);
    source.values.forEach((value,index)=>{
      const group=inspector.useRegion?Number(!!selectedRoi?.has(result.positions[index])):result.labels[index];
      sums[group]+=value;
      if(value>0)positives[group]++;
    });
    const means=sums.map((sum,i)=>response.groups[i]?sum/response.groups[i]:null);
    const detection=positives.map((count,i)=>response.groups[i]?count/response.groups[i]:null);
    const target=response.target,inside=means[target],rest=source.values.length-response.groups[target];
    const outside=rest?(sums.reduce((total,sum,i)=>total+(i===target?0:sum),0)/rest):null;
    return [...response.features,{column:source.column,id:source.id,name:source.name,means,detection,inside,outside,
      delta:inside===null||outside===null?null:inside-outside}];
  },[response,source,kind,inspector.useRegion,selectedRoi,result]);
  const chartValues=useMemo(()=>{
    if(kind!=="heatmap"||!zscore) return features.map(f=>f.means);
    return features.map(f=>{
      const means=f.means.filter(v=>v!==null),center=means.reduce((sum,v)=>sum+v,0)/means.length;
      const sd=Math.sqrt(means.reduce((sum,v)=>sum+(v-center)**2,0)/means.length);
      return f.means.map(v=>v===null?null:sd?(v-center)/sd:0);
    });
  },[features,kind,zscore]);
  const choose=(row:FeatureRow,group?:number)=>{
    if(group!==undefined&&!inspector.useRegion)onCluster(group);
    inspector.choose(row);
  };
  if(kind==="violin"||kind==="box"){
    if(!source) return <EmptyAnalysis title={inspector.column.error?t("Could not read the source feature.","无法读取源特征。"):
      !inspector.chosen&&response&&!response.features.length?t("No ranked feature is available. Search the source matrix in the inspector.",
        "暂无可用的排名特征，可在检查器中搜索源矩阵。"):t("Loading source feature distribution…","正在读取源特征分布…")}>
      <button type="button" className="btn secondary" onClick={openPicker}>{t("Search the source matrix","搜索源矩阵")}</button>
    </EmptyAnalysis>;
    const groups=result.sizes.map((_,i)=>source.values.filter((_,index)=>result.labels[index]===i).sort((a,b)=>a-b));
    const max=Math.max(...source.values),width=760,height=355,step=(width-90)/groups.length;
    const y=(v:number)=>height-45-v/(max||1)*(height-75);
    return <ScientificChart title={source.name+" · "+(kind==="violin"?t("Violin plot","小提琴图"):t("Box plot","箱线图"))} width={width} height={height}
      description={t("Published X · median, quartiles and observed extremes. KDE only for variable groups with ≥5 positions.",
        "发布矩阵 X · 中位数、四分位数及观测极值。仅对至少 5 个位点且有变化的簇估计密度。")}>
      <text x="12" y="30" data-axis="">{fmt(max)}</text><text x="22" y={height-42} data-axis="">0</text>
      {groups.map((values,i)=>{
        if(!values.length) return null;
        const x=59+step*(i+.5),lo=values[0],hi=values.at(-1)!, q=[.25,.5,.75].map(p=>percentile(values,p)!);
        const mean=values.reduce((sum,v)=>sum+v,0)/values.length;
        const bandwidth=1.06*Math.sqrt(values.reduce((sum,v)=>sum+(v-mean)**2,0)/values.length)*values.length**-.2;
        const density=kind==="violin"&&values.length>=5&&bandwidth>0?Array.from({length:35},(_,j)=>{
          const level=lo+(hi-lo)*j/34;
          return [level,values.reduce((sum,v)=>sum+Math.exp(-.5*((level-v)/bandwidth)**2),0)] as const;
        }):[];
        const maxDensity=Math.max(1,...density.map(point=>point[1]));
        const silhouette=[...density.map(([v,d])=>[x-step*.37*d/maxDensity,y(v)]),
          ...[...density].reverse().map(([v,d])=>[x+step*.37*d/maxDensity,y(v)])];
        return <Activate key={i} label={t("Cluster ","簇 ")+(i+1)+" · n="+values.length+" · median "+fmt(q[1])} action={()=>onCluster(i)}>
          {density.length>0&&<polygon points={silhouette.map(p=>p.join(",")).join(" ")} fill="#91b6e9" opacity=".58"/>}
          <line x1={x} x2={x} y1={y(lo)} y2={y(hi)} stroke="#4874ab"/>
          <rect x={x-8} y={y(q[2])} width="16" height={Math.max(1,y(q[0])-y(q[2]))} fill="#5f8ec7"/>
          <path d={`M${x-10},${y(q[1])}h20`} stroke="#153b6c" strokeWidth="2"/>
          <text x={x} y={height-17} textAnchor="middle" fill="inherit">{i+1}</text>
        </Activate>;
      })}
    </ScientificChart>;
  }
  if(!response||!features.length) return <div className="chart-empty">{response?t("No eligible features in this selection.","该选择没有符合条件的特征。"):t("Waiting for the source feature summary…","正在等待源矩阵特征统计…")}</div>;
  if(kind==="ranking") return <section className="feature-ranking"><h2>{t("Feature ranking","代表特征排序")} · {response.modality}{" "}
    <InfoTip label={t("Feature ranking","代表特征排序")}>{t("Features are ranked by the difference between group and rest means in published X.",
      "特征按发布矩阵 X 中目标组与其余位点的均值差排序。")}</InfoTip></h2>
    <table><thead><tr>{["#",t("Feature","特征"),t("Inside X","簇内 X"),t("Outside X","簇外 X"),"Δ X"].map(title=><th key={title}>{title}</th>)}</tr></thead>
      <tbody>{features.map((row,i)=><tr key={row.column} data-selected={inspector.chosen?.column===row.column}>
        <td>{i<response.features.length?i+1:<span title={t("Selected outside this ranking","当前选择未列入此排名")}>—</span>}</td>
        <th><button className="text-link" aria-pressed={inspector.chosen?.column===row.column} onClick={()=>choose(row)}>{row.name}</button></th>
        <td>{fmt(row.inside)}</td><td>{fmt(row.outside)}</td><td>{fmt(row.delta)}</td></tr>)}</tbody></table></section>;
  const width=Math.max(710,features.length*31+80), step=(width-80)/features.length, row=29, top=108;
  const max=Math.max(0,...features.flatMap(f=>f.means.map(v=>v??0))),standardized=kind==="heatmap"&&zscore;
  const heat=(value:number|null)=>value===null?"#8b8d93":swatch(settings.ramp,standardized?(value+3)/6:value/(max||1));
  const labels=response.groups.map((_,i)=>inspector.useRegion?(i?t("ROI","区域"):t("Rest","其余")):String(i+1));
  const title=kind==="heatmap"?t("Feature heatmap","特征热图"):t("Feature dot plot","特征气泡图");
  const bottom=top+labels.length*row+35;
  return <ScientificChart title={title+" · "+response.modality} width={width} height={bottom+30}
    actions={kind==="heatmap"?<label className="analysis-check"><input type="checkbox" checked={zscore} onChange={e=>setZscore(e.target.checked)}/>Z-score</label>:undefined}
    description={standardized?t("Per-feature Z-score of group means, clipped at ±3 for color. Hover shows published X mean.","颜色为各特征的组均值 Z-score，显示范围 ±3；悬停查看发布 X 均值。"):
      kind==="dot"?t("Color = mean published X. Area = share of positions with X > 0.","颜色表示发布 X 均值；面积表示 X > 0 的位点比例。"):
        t("Color = mean published X. Gray = no positions.","颜色表示发布 X 均值；灰色表示无位点。")}>
    {features.map((f,j)=><text key={f.column} transform={`translate(${65+step*j+step/2},${top-9}) rotate(-58)`}
      fontSize="10" fill="inherit" data-axis=""><title>{f.name}</title>{f.name.length>17?f.name.slice(0,15)+"…":f.name}</text>)}
    {labels.map((label,i)=><text x="12" y={top+i*row+19} fontSize="12" fill="inherit" data-axis="" key={i}>{label}</text>)}
    {features.flatMap((f,j)=>f.means.map((mean,i)=>{
      const x=65+step*j,y=top+row*i,color=heat(chartValues[j][i]),detect=f.detection[i];
      const selected=inspector.chosen?.column===f.column;
      return <Activate key={f.column+":"+i} label={`${f.name} · ${labels[i]} · X ${fmt(mean)} · ${detect===null?"—":(detect*100).toFixed(1)+"%"}`}
        selected={selected} action={()=>choose(f,i)}>
        {kind==="heatmap"?<rect x={x+1} y={y+1} width={step-2} height={row-2} rx="2" fill={color}/>:
          <><rect x={x} y={y} width={step} height={row} fill="transparent"/>{detect!==null&&
            <circle cx={x+step/2} cy={y+row/2} r={12*Math.sqrt(detect)} fill={color}/>}</>}
        {selected&&<rect x={x+1} y={y+1} width={step-2} height={row-2} rx="2" fill="none"
          stroke="#2563eb" strokeWidth="2" pointerEvents="none"/>}
      </Activate>;
    }))}
    <g data-legend=""><text x="67" y={bottom} fontSize="12" fill="inherit">{standardized?"−3":"0"}</text>
      {Array.from({length:50},(_,i)=><rect key={i} x={97+i*3} y={bottom-9} width="3.1" height="9" fill={swatch(settings.ramp,i/49)}/>)}
      <text x="252" y={bottom} fontSize="12" fill="inherit">{standardized?"+3":fmt(max)}</text>
      {kind==="dot"&&[.25,.5,1].map((v,i)=><g key={v} transform={`translate(${375+65*i} ${bottom-4})`}>
        <circle r={12*Math.sqrt(v)} fill="#7d8fa6"/><text x="15" y="4" fontSize="11" fill="inherit">{v*100}%</text></g>)}</g>
  </ScientificChart>;
}
