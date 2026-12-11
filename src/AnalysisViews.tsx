import { useMemo, type ReactNode } from "react";
import type { Slice } from "./data";
import { Plot, PlotTools, type MetricLayer, type PlotLayer, type View } from "./Plot";
import {alternateCluster,useVisuals} from "./visualSettings";
import type { GraphResult, Grouping } from "./analysisApi";
import { clusterColorById, type ClusterColorResolver } from "./clusterColors";
import { graphTones, type GraphLayer, type GraphTone } from "./plotMotion";
import { useModalityName, type Dataset } from "./datasets";
import { useText } from "./i18n";
import {InfoTip} from "./WorkspaceToolbar";

interface ViewProps {
  dataset: Dataset;
  data: Slice;
  selected: number | null;
  onSelect: (index: number)=>void;
  onClear?: ()=>void;
  view: View;
  onView: (view: View)=>void;
  size: number;
  opacity?: number;
  emphasized?:ReadonlySet<string>;
}

export function AnalysisPlot({title,subtitle,footer,layer,graphOverlay,help,dataset,...props}: ViewProps & {
  title:string;subtitle?:string;footer:ReactNode;layer:PlotLayer;graphOverlay?:GraphLayer;help?:string;
}) {
  const {settings}=useVisuals();
  return <section className="plot-panel analysis-plot">
    <div className="plot-header"><b>{title}</b>{subtitle&&<span>{subtitle}</span>}{help&&<InfoTip label={title}>{help}</InfoTip>}</div>
    <Plot {...props} mod={dataset.modalities[0]} feature={props.data.default[dataset.modalities[0]]} layer={layer} graphOverlay={graphOverlay}
      viewTitle={[title,subtitle].filter(Boolean).join(" · ")}/>
    <div className="plot-footer"><div className="analysis-plot-caption">{settings.legend&&footer}</div>
      <PlotTools view={props.view} onView={props.onView}/>
    </div>
  </section>;
}

export function compareNeighbors(a: readonly number[], b: readonly number[]) {
  const left=new Set(a), right=new Set(b), tones=new Map<number,GraphTone>();
  let shared=0;
  for (const node of left) {
    const common=right.has(node);
    tones.set(node,common?"shared":"a");
    if (common) shared++;
  }
  for (const node of right) if (!left.has(node)) tones.set(node,"b");
  return {tones,shared,onlyA:left.size-shared,onlyB:right.size-shared,jaccard:tones.size?shared/tones.size:null};
}

export function GraphPlot({result, global, difference, counterpart, edgeOpacity, edgeWidth, metric, metricLegend, showLocal=true, ...props}: ViewProps & {
  result?: GraphResult; global: boolean; difference: boolean; counterpart?: GraphResult;
  edgeOpacity: number; edgeWidth: number; metric?: MetricLayer; metricLegend?: ReactNode; showLocal?: boolean;
}) {
  const t=useText(), name=useModalityName(props.dataset), {selected}=props;
  const overlap=useMemo(()=>selected!==null&&difference&&result&&counterpart
    ?compareNeighbors(result.neighbors[selected],counterpart.neighbors[selected]):undefined,[selected,difference,result,counterpart]);
  const layer=useMemo<Extract<PlotLayer,{kind:"graph"}>>(() => {
    const paint={kind:"graph" as const,edgeOpacity,edgeWidth};
    if (!result||difference&&!counterpart) return {...paint,edges:[]};
    if (selected === null) return {...paint,edges:global?result.display_edges:[]};
    if (!showLocal) return {...paint,edges:[]};
    const tones=overlap?.tones;
    const neighbors=tones?[...tones.keys()]:result.neighbors[selected];
    return {...paint,neighbors,tones,edges:neighbors.map(i=>[selected,i])};
  },[result,global,difference,counterpart,selected,edgeOpacity,edgeWidth,overlap,showLocal]);

  return <AnalysisPlot {...props} layer={metric??layer} graphOverlay={metric?layer:undefined}
    help={metric?t("Colors show neighborhood overlap across the tissue. Select a position to inspect its neighbors.",
      "颜色显示全切片邻域重合度。选择位点可检查其邻居。"):t("Select a position to see its outgoing neighbors. Overview uses an edge sample.",
      "选择位点以查看其出邻居。总览采用连边抽样。")}
    title={metric?t("Neighborhood agreement map","全组织邻域一致性热图")
      :difference&&result&&counterpart?name(result.configuration.modality)+" / "+name(counterpart.configuration.modality)
      :result ? name(result.configuration.modality) + t(" KNN"," KNN 图") : t("Spatial positions","空间位点")}
    subtitle={result ? (metric&&counterpart?name(result.configuration.modality)+" / "+name(counterpart.configuration.modality)+" · ":"")+"K = "+result.configuration.k : undefined}
    footer={metric?<div className="agreement-footer">{metricLegend}{overlap&&<small className="agreement-current">
      {t("Selected Jaccard","选中位点 Jaccard")} <strong>{overlap.jaccard?.toFixed(3)??"—"}</strong>
    </small>}{layer.tones&&<DifferenceKey/>}</div>
      :difference&&selected!==null&&layer.tones?<DifferenceKey/>
      :!result||difference&&!counterpart ? t("Edges appear when the graph is ready","图计算完成后显示连边")
      : global&&selected===null ? t("Undirected display sample","无向边显示抽样") + " · " + layer.edges.length.toLocaleString() + " / " + result.statistics.undirected_edges.toLocaleString()
        : selected === null ? t("Select a position to show outgoing neighbors","选择位点以显示其出邻居")
          : t("Outgoing neighbors","出邻居") + " · " + result.configuration.k}/>;
}

function DifferenceKey() {
  const t=useText();
  return <div className="difference-key">
    {([ ["a",t("A only","仅 A")], ["shared",t("Shared","共同")], ["b",t("B only","仅 B")] ] as const).map(([tone,label])=>
      <span key={tone}><i style={{backgroundColor:graphTones[tone]}}/>{label}</span>)}
  </div>;
}

export function DifferenceStats({a,b,selected,dataset}: {a: GraphResult; b:GraphResult; selected:number; dataset:Dataset}) {
  const t=useText(), name=useModalityName(dataset);
  const {onlyA,shared,onlyB,jaccard}=compareNeighbors(a.neighbors[selected],b.neighbors[selected]);
  return <section className="analysis-summary">
    <div className="kicker">{t("Neighborhood overlap","邻域重合")}</div>
    <Statistic label={name(a.configuration.modality)+t(" only"," 独有")} value={onlyA}/>
    <Statistic label={t("Shared neighbors","共同邻居")} value={shared}/>
    <Statistic label={name(b.configuration.modality)+t(" only"," 独有")} value={onlyB}/>
    <Statistic label={t("Neighbors A / B","邻居 A / B")} value={`${onlyA+shared} / ${onlyB+shared}`}/>
    <Statistic label={t("Union neighbors","并集邻居")} value={onlyA+onlyB+shared}/>
    <Statistic label={t("Jaccard similarity","Jaccard 相似度")} value={jaccard===null?"—":jaccard.toFixed(3)}/>
    <small>{t("Overlap of outgoing neighbors for this spot.","比较该位点的出邻居集合重合度。")}</small>
  </section>;
}

export function GraphStats({result, selected, data, dataset}: {result: GraphResult; selected: number|null; data: Slice; dataset:Dataset}) {
  const t=useText(), name=useModalityName(dataset), s=result.statistics;
  return <section className="analysis-summary">
    <div className="kicker">{name(result.configuration.modality)} · {t("Graph statistics","图统计")}</div>
    <Statistic label={t("Metric","距离度量")} value={t("Euclidean","欧氏")}/>
    <Statistic label={t("Nodes · K","节点 · K")} value={s.nodes.toLocaleString()+" · "+result.configuration.k}/>
    <Statistic label={t("Directed edges","有向边")} value={s.directed_edges.toLocaleString()}/>
    <Statistic label={t("Undirected edges","无向边")} value={s.undirected_edges.toLocaleString()}/>
    <Statistic label={t("Mean undirected degree","无向平均度")} value={s.mean_undirected_degree.toFixed(2)}/>
    <Statistic label={t("Connected components","连通分量")} value={s.components}/>
    {selected!==null && <div className="neighbor-detail">
      <b>{data.spots[selected][0]}</b>
      <small>{t("Neighbor ID · distance","邻居 ID · 距离")}</small>
      <ol>{result.neighbors[selected].map((i,j)=><li key={i}>
        <span>{data.spots[i][0]}</span><span>{result.distances[selected][j].toFixed(3)}</span>
      </li>)}</ol>
    </div>}
  </section>;
}

export function Statistic({label,value}:{label: string; value: ReactNode}) {
  return <div className="property"><span>{label}</span><b>{value}</b></div>;
}

export function ClusterPlot({group, coordinates, highlighted, pinned, onHighlight, onPreview,
  comparisonConfig, colorForCluster, matching, ...props}: ViewProps & {
  group: Grouping; coordinates?: [number,number][]; highlighted: number|null;
  pinned?: number|null; onHighlight?: (id:number|null)=>void; onPreview?: (id:number|null)=>void;
  comparisonConfig?: string; colorForCluster?: ClusterColorResolver;matching?:readonly (number|null)[];
}) {
  const t=useText(), name=useModalityName(props.dataset);
  const {settings}=useVisuals();
  const resolve=colorForCluster??(settings.categorical==="contrast"?alternateCluster:clusterColorById);
  const colors=useMemo(()=>Array.from({length:group.sizes.length},(_,id)=>resolve(id)),[group.sizes.length,resolve]);
  const layer=useMemo<PlotLayer>(()=>({kind:"clusters",labels:group.labels,colors,coordinates,highlighted}),
    [group.labels,colors,coordinates,highlighted]);
  return <AnalysisPlot {...props} layer={layer}
    help={coordinates?t("Each point is a position in the UMAP embedding. Select it to link to the same tissue position.",
      "每个点表示 UMAP 嵌入中的一个位点。选择后同步到同一组织位点。"):
      t("Colors mark cluster assignments. Selecting a position or legend item highlights it in the linked views.",
        "颜色标注聚类分组。选择位点或图例可在联动视图中高亮。")}
    title={comparisonConfig ? group.display??name(group.modality) : coordinates ? "UMAP" : t("Spatial cluster map","空间聚类图")}
    subtitle={comparisonConfig ?? name(group.modality)}
    footer={<div className="cluster-swatches" role="group" aria-label={t("Clusters","聚类类别")}>
      {group.sizes.map((count,i)=>{
        const reference=matching?.[i];
        const matched=matching?(reference==null?t("Unmatched","未匹配"):t("Reference cluster ","参考簇 ")+(reference+1)):null;
        const title=t("Cluster ","簇 ")+(i+1)+" · "+count+(matched?" · "+matched:"");
        const swatch=<><i style={{backgroundColor:colors[i]}} />{i+1}
          {matching&&<small className="legend-match">{reference==null?"∅":"→"+(reference+1)}</small>}</>;
        return onHighlight ? <button key={i} type="button" title={title} aria-label={title}
          aria-pressed={pinned===i} onClick={()=>onHighlight(pinned===i?null:i)}
          onPointerEnter={()=>onPreview?.(i)} onPointerLeave={()=>onPreview?.(null)}>{swatch}</button>
          : <span key={i} title={title}>{swatch}</span>;
      })}
    </div>}/>;
}

export function ClusterLegend({group,total,highlighted,onHighlight,onPreview,colorForCluster,matching}: {
  group: Grouping; total: number; highlighted: number|null;
  onHighlight: (next:number|null)=>void; onPreview?: (next:number|null)=>void; colorForCluster?: ClusterColorResolver;
  matching?:readonly (number|null)[];
}) {
  const t=useText();
  const {settings}=useVisuals();
  const resolve=colorForCluster??(settings.categorical==="contrast"?alternateCluster:clusterColorById);
  return <div className="cluster-legend">
    {group.sizes.map((count,i)=><button type="button" key={i} aria-pressed={highlighted===i}
      onClick={()=>onHighlight(highlighted===i?null:i)} onPointerEnter={()=>onPreview?.(i)} onPointerLeave={()=>onPreview?.(null)}>
      <span><i style={{backgroundColor:resolve(i)}} />{t("Cluster ","簇 ")}{i+1}
        {matching&&<small className="legend-match"> · {matching[i]==null?t("unmatched","未匹配"):
          t("ref. ","参考 ")+(matching[i]+1)}</small>}</span>
      <span>{count.toLocaleString()} · {(100*count/total).toFixed(1)}%</span>
    </button>)}
  </div>;
}

