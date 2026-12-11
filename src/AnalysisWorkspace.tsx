import {useEffect,useMemo,useRef,useState} from "react";
import {createPortal} from "react-dom";
import { ArrowLeft, ArrowRight, BookOpen, Crosshair, Network, PanelRightClose, PanelRightOpen, SlidersHorizontal } from "lucide-react";
import {useModalityName, type Dataset} from "./datasets";
import type { Slice } from "./data";
import { useText } from "./i18n";
import { origin,Legend,Plot,type View } from "./Plot";
import { AnalysisPlot, ClusterLegend, ClusterPlot, DifferenceStats, GraphPlot, GraphStats, Statistic } from "./AnalysisViews";
import { Field, ModelFields, RunControl, Weight, equalWeights, percent } from "./AnalysisControls";
import { NumericParameter } from "./NumericParameter";
import { OverlapTable, PaletteControl, useCompareColors, type PaletteMode } from "./CompareColors";
import { TaskFeedback, useElapsed } from "./TaskFeedback";
import { RoiManager,RoiTools,useRoi } from "./ROI";
import { FeatureChart,InspectorControls,useFeatureInspection,type FeatureView } from "./FeatureInspector";
import { AgreementControls,AgreementLegend,AgreementStats,NetworkView,useAgreement,useAgreementLabels } from "./GraphAdvanced";
import { agreementScale,type AgreementRange } from "./neighborhood";
import type {MetricLayer} from "./Plot";
import { ComparePublication,CompositionChart,OverlapChart,SankeyChart,usePartitions,type ComparisonView } from "./CompareCharts";
import {alternateCluster,useVisuals,type Ramp} from "./visualSettings";
import {guideAction} from "./Guide";
import {EmptyAnalysis,WorkspaceToolbar} from "./WorkspaceToolbar";
import { clusterColorById } from "./clusterColors";
import type {AnalysisExample} from "./analysisExamples";
import { AnalysisHistory } from "./AnalysisHistory";
import { archive,type AnalysisRecord } from "./history";
import { saveCsv,saveJson } from "./exportFiles";
import {
  request, useAnalysisHealth, useAutomaticCalculation, useCalculation, type ClusterResult, type Comparison,
  type Config, type GraphResult, type GraphType, type Grouping,type Model, type PrepSummary, type WorkspaceMode,
} from "./analysisApi";

const defaults: Config = {algorithm:"kmeans",clusters:6,k:6,seed:42};
const emptyLayer = {kind:"graph", edges:[]} as const;

export function useWorkspaceLabels() {
  const t=useText();
  return {
    explore: t("Explore","探索"),
    graph: t("Graph Lab","图结构实验室"),
    clustering: t("Clustering","聚类"),
    compare: t("Compare","结果比较"),
    guided: t("Guided analysis","引导式分析"),
  };
}

export function AnalysisWorkspace({mode,setMode,dataset,data,size,setSize,right,setRight,view,onView,historyHost,example}: {
  mode:WorkspaceMode; setMode:(mode:WorkspaceMode)=>void;dataset:Dataset; data:Slice; size:number; setSize:(value:number)=>void;
  right:boolean;setRight:(open:boolean)=>void;view:View;onView:(view:View)=>void;historyHost:HTMLElement|null;example?:AnalysisExample;
}) {
  const t=useText(), labels=useWorkspaceLabels(), name=useModalityName(dataset);
  const models = [...dataset.modalities, ...(dataset.modalities.length>1?["Fusion"]:[])];
  const graphTypes = ["Spatial", ...models];
  const {health,retry}=useAnalysisHealth(mode!=="explore");
  const [step,setStep]=useState(0);
  const [model,setModel]=useState<Model>(example?.modality??dataset.modalities[0]);
  const [clusterConfig,setClusterConfig]=useState(example?.module==="clustering"?example.config??defaults:defaults);
  const [compareConfig,setCompareConfig]=useState(example?.module==="compare"?example.config??defaults:defaults);
  const [graphWeights,setGraphWeights]=useState(()=>equalWeights(dataset.modalities));
  const [clusterWeights,setClusterWeights]=useState(()=>example?.module==="clustering"&&example.weights||equalWeights(dataset.modalities));
  const [compareWeights,setCompareWeights]=useState(()=>example?.module==="compare"&&example.weights||equalWeights(dataset.modalities));
  const [views,setViews]=useState(()=>[...dataset.modalities.slice(0,2),...(models.includes("Fusion")?["Fusion"]:[])]);
  const [graphType,setGraphType]=useState<GraphType>(example?.graph?.modality??"Spatial");
  const [graphK,setGraphK]=useState(example?.graph?.k??6);
  const [paired,setPaired]=useState(false);
  const [graphView,setGraphView]=useState<"local"|"global"|"difference"|"agreement"|"network">(example?.graph?"agreement":"local");
  const [graphB,setGraphB]=useState(example?.graph?.counterpart??dataset.modalities[0]);
  const [networkCompare,setNetworkCompare]=useState(false);
  const [pickerRequested,setPickerRequested]=useState(false);
  const [showAgreementEdges,setShowAgreementEdges]=useState(true);
  const [agreementMode,setAgreementMode]=useState<AgreementRange>("data");
  const [agreementRange,setAgreementRange]=useState<[number,number]>([0,1]);
  const [agreementBin,setAgreementBin]=useState<number|null>(null);
  const [agreementRamp,setAgreementRamp]=useState<Ramp>();
  const [edgeOpacity,setEdgeOpacity]=useState(55);
  const [edgeWidth,setEdgeWidth]=useState(1.7);
  const [opacities,setOpacities]=useState<Partial<Record<WorkspaceMode,number>>>({});
  const [editing,setEditing]=useState(false);
  const {spot:selected,setSpot:setSelected}=useRoi()!;
  const [umapView,setUmapView]=useState(origin);
  const [highlight,setHighlight]=useState<number|null>(null);
  const [comparisonHighlights,setComparisonHighlights]=useState<Record<string,number|null>>({});
  const [preview,setPreview]=useState<{modality:string; id:number}|null>(null);
  const [paletteMode,setPaletteMode]=useState<PaletteMode>("shared");
  const [reference,setReference]=useState<string|null>(null);
  const [clusterView,setClusterView]=useState<"maps"|"spatial"|"umap"|"composition"|FeatureView>("maps");
  const [compareView,setCompareView]=useState<ComparisonView>(example?.view==="sankey"?"sankey":"spatial");
  const [pair,setPair]=useState<[string,string]>();
  const [marked,setMarked]=useState<ReadonlySet<string>>(new Set());
  const [historical,setHistorical]=useState<AnalysisRecord[]>([]);
  const [historyError,setHistoryError]=useState(false);
  const [compareCameras,setCompareCameras]=useState<Record<string,View>>({});
  const {settings}=useVisuals();
  const metricRamp=agreementRamp??settings.ramp;
  const colorDefault=settings.categorical==="contrast"?alternateCluster:clusterColorById;

  const guided=mode==="guided";
  const active=guided ? (["dataset","preprocess","graph","clustering","compare"] as const)[step] : mode;
  const steps=[t("Dataset","数据集"),t("Preprocessing","预处理"),t("Graph","图构建"),
    t("Clustering & fusion","聚类与融合"),t("Compare","结果比较")];
  const pointOpacity=opacities[mode]??100;
  const setPointOpacity=(value:number)=>setOpacities(current=>({...current,[mode]:value}));
  const modelParams=(config:Config)=>({...config,k:config.algorithm==="spectral"?config.k:6,dataset:dataset.id});
  const clusteringParams={...modelParams(clusterConfig),modality:model,weights:model==="Fusion"?clusterWeights:null};
  const difference=graphView==="difference"||graphView==="agreement";
  const network=graphView==="network";
  const comparison=difference||(network&&networkCompare);
  const counterpart=graphB===graphType?graphTypes.find(type=>type!==graphType)!:graphB;
  const graphModels=comparison?[graphType,counterpart]:paired&&!network?["Spatial",graphType==="Spatial"?dataset.modalities[0]:graphType]:[graphType];
  const graphParams=graphModels.map(modality=>({dataset:dataset.id,k:graphK,modality,weights:modality==="Fusion"?graphWeights:null}));
  const compareParams={...modelParams(compareConfig),views,weights:views.includes("Fusion")?compareWeights:null};
  const offline=health!=="ready";
  const graphCache=useRef(new Map<string,GraphResult>());
  const hasGraphs=graphParams.every(params=>graphCache.current.has(JSON.stringify(params)));
  const prep=useCalculation<PrepSummary>();
  const graphs=useAutomaticCalculation(JSON.stringify(graphParams),active==="graph"&&(!offline||hasGraphs)&&!editing,90,
    (signal,progress)=>Promise.all(graphParams.map(async params=>{
      const key=JSON.stringify(params),previous=graphCache.current.get(key);
      if(previous)return {...previous,cached:true};
      const result=await request<GraphResult>("graph",signal,params,data,progress);
      if(!signal.aborted){
        graphCache.current.set(key,result);
        if(graphCache.current.size>12)graphCache.current.delete(graphCache.current.keys().next().value!);
      }
      return result;
    })));
  const clusters=useAutomaticCalculation(JSON.stringify(clusteringParams),active==="clustering"&&!offline&&!editing,220,
    (signal,progress)=>request<ClusterResult>("clustering",signal,clusteringParams,data,progress));
  const compare=useAutomaticCalculation(JSON.stringify(compareParams),active==="compare"&&!offline&&!editing,220,
    (signal,progress)=>request<Comparison>("compare",signal,compareParams,data,progress));
  const graphResults=graphs.result?.value, clusterResult=clusters.result?.value, liveCompare=compare.result?.value;
  const savedGroups=useMemo(()=>historical.flatMap(record=>{
    if(record.kind==="clustering"){
      const group=record.result as ClusterResult;
      return [{...group,modality:record.id,display:record.name||name(group.modality)+" · "+group.configuration.clusters,
        sourceModality:group.modality,sourceConfig:group.configuration}];
    }
    const result=record.result as Comparison;
    return result.results.map(group=>({...group,modality:record.id+"-"+group.modality,
      display:(record.name?record.name+" · ":"")+name(group.modality)+" · "+result.configuration.clusters,
      sourceModality:group.modality,sourceConfig:result.configuration}));
  }).slice(0,3),[historical,dataset.id]);
  const compareResult=useMemo(()=>{
    if(!savedGroups.length) return liveCompare;
    const fallback=historical[0].result as Comparison;
    return {...(liveCompare??fallback),results:[...savedGroups,...(liveCompare?.results??[])].slice(0,3),agreement:[]};
  },[liveCompare,savedGroups,historical]);
  const groups=compareResult?.results??[];
  const pairs=groups.flatMap((left,i)=>groups.slice(i+1).map((right,j)=>({ids:[left.modality,right.modality] as [string,string],
    index:[i,i+j+1] as [number,number]})));
  const pairChoice=pairs.find(choice=>choice.ids[0]===pair?.[0]&&choice.ids[1]===pair[1])??pairs[0];
  const effectivePair=pairChoice?.index??[0,1] as const;
  const partition=usePartitions(compareResult?.positions??[],groups,effectivePair);
  const agreement=useAgreement(graphView==="agreement"?graphResults?.[0]:undefined,graphView==="agreement"?graphResults?.[1]:undefined);
  const mapping=useMemo(()=>agreement?agreementScale(agreement,agreementMode,agreementRange):undefined,
    [agreement,agreementMode,agreementRange]);
  const agreementFocus=useMemo(()=>agreement&&agreementBin!==null?new Set(data.spots.flatMap(([id],i)=>{
    const value=agreement[i];
    return value!==null&&Math.min(9,Math.floor(value*10))===agreementBin?[id]:[];
  })):undefined,[agreement,agreementBin,data.spots]);
  const agreementLabels=useAgreementLabels(agreementMode,mapping?.lo??0,mapping?.hi??1);
  const agreementMetric=useMemo<MetricLayer|undefined>(()=>agreement&&mapping?{
    kind:"metric",values:agreement,title:"Jaccard",...mapping,scaleLabel:agreementLabels.label,legendEnds:agreementLabels.ends,ramp:metricRamp,
  }:undefined,[agreement,mapping,agreementLabels.label,agreementLabels.ends[0],agreementLabels.ends[1],metricRamp]);
  const feature=useFeatureInspection(dataset,data,clusters.stale?undefined:clusterResult,highlight,active==="clustering",
    ["heatmap","dot","violin","box","ranking"].includes(clusterView));
  const column=feature.column.stale||!feature.chosen||!feature.mapFeature?undefined:feature.column.result?.value;
  const embeddings=useAutomaticCalculation<Record<string,[number,number][]>>(
    JSON.stringify([compareResult?.configuration,groups.map(group=>group.modality)]),active==="compare"&&compareView==="umap"&&!!compareResult&&!offline,80,
    async(signal,progress)=>Object.fromEntries(await Promise.all(groups.map(async group=>{
      if(group.embedding) return [group.modality,group.embedding];
      const source=savedGroups.find(saved=>saved.modality===group.modality);
      const config=source?.sourceConfig??compareResult!.configuration;
      const modality=source?.sourceModality??group.modality;
      const response=await request<{embedding:[number,number][]}>("embedding",signal,{dataset:dataset.id,modality,seed:config.seed,
        weights:modality==="Fusion"?config.weights:null},data,progress);
      return [group.modality,response.embedding];
    }))));
  const {reference:colorReference,alignments}=useCompareColors(compareResult,paletteMode,reference);
  useEffect(()=>{if(!example&&clusterResult&&!clusters.stale)archive("clustering",dataset.id,clusterResult).catch(()=>setHistoryError(true));},[clusterResult,clusters.stale,dataset.id,example]);
  useEffect(()=>{if(!example&&liveCompare&&!compare.stale)archive("compare",dataset.id,liveCompare).catch(()=>setHistoryError(true));},[liveCompare,compare.stale,dataset.id,example]);
  useEffect(()=>{if(!example&&graphResults&&!graphs.stale)graphResults.forEach(graph=>archive("graph",dataset.id,graph).catch(()=>setHistoryError(true)));},[graphResults,graphs.stale,dataset.id,example]);
  useEffect(()=>{if(prep.result)archive("preprocess",dataset.id,prep.result.value).catch(()=>setHistoryError(true));},[prep.result,dataset.id]);
  useEffect(()=>setHighlight(null),[clusterResult]);
  useEffect(()=>{setComparisonHighlights({});setPreview(null);setMarked(new Set());},[compareResult]);
  useEffect(()=>{setEditing(false);setPreview(null);},[active]);
  const activeCalculation=active==="graph"?graphs:active==="compare"?compare:active==="clustering"?clusters:undefined;
  const activity=active==="preprocess"?prep:active==="compare"&&compareView==="umap"&&embeddings.started!==null?embeddings:activeCalculation;
  const activeElapsed=useElapsed(activity?.started??null);
  useEffect(()=>{
    if(!pickerRequested||!right)return;
    document.querySelector<HTMLButtonElement>(".analysis-inspector .source-feature-picker > button")?.click();
    setPickerRequested(false);
  },[pickerRequested,right]);
  const previousGraph=useRef<GraphResult>(undefined);
  const previousCluster=useRef<ClusterResult>(undefined);
  useEffect(()=>{
    const result=graphResults?.[0];
    if(active!=="graph"||!result||graphs.stale)return;
    const prior=previousGraph.current?.configuration;
    if(prior&&prior.k!==result.configuration.k)guideAction("graph-k-ready");
    if(prior&&prior.modality!==result.configuration.modality)guideAction("graph-type-ready");
    previousGraph.current=result;
    if(graphView==="difference"||graphView==="agreement")guideAction("graph-"+graphView);
  },[active,graphResults,graphs.stale,graphView]);
  useEffect(()=>{
    if(active!=="clustering"||!clusterResult||clusters.stale)return;
    const previous=previousCluster.current?.configuration,current=clusterResult.configuration;
    if(current.modality!=="Fusion")guideAction("cluster-ready");
    if(previous&&previous.clusters!==current.clusters)guideAction("cluster-count-ready");
    if(current.modality==="Fusion"){
      guideAction("fusion-ready");
      if(previous?.modality==="Fusion"&&JSON.stringify(previous.weights)!==JSON.stringify(current.weights))guideAction("fusion-weights-ready");
    }
    previousCluster.current=clusterResult;
  },[active,clusterResult,clusters.stale]);
  useEffect(()=>{
    if(active==="compare"&&compareResult&&!compare.stale){
      guideAction("compare-ready");
      if(!["overlap","difference"].includes(compareView)||partition)guideAction("compare-"+compareView);
    }
  },[active,compareResult,compare.stale,compareView,partition]);
  useEffect(()=>{
    if(active!=="clustering"||feature.summary.stale)return;
    if(["ranking","heatmap","dot"].includes(clusterView)&&feature.summary.result?.value.features.length)guideAction("clustering-"+clusterView);
    if((clusterView==="box"||clusterView==="violin")&&!feature.column.stale&&feature.column.result)guideAction("distribution-ready");
  },[active,clusterView,feature.summary.result,feature.summary.stale,feature.column.result,feature.column.stale]);
  const props={dataset,data,selected,onSelect:setSelected,onClear:()=>setSelected(null),view,onView,size,opacity:pointOpacity/100};
  const groupName=(group:Grouping)=>group.display??name(group.modality);
  const chartProps={groups,positions:compareResult?.positions??[],dataset:dataset.id,name:groupName,
    color:(group:Grouping,i:number)=>(alignments[group.modality]?.color??colorDefault)(i),
    marked,onMark:(ids:string[])=>{setMarked(new Set(ids));if(ids.length&&compareView==="sankey")guideAction("compare-linked");}};
  const selectCluster=(id:number|null)=>{setHighlight(id);if(id===null)setMarked(new Set());else guideAction("cluster-focus");};
  const pickSpot=(row:number)=>{setSelected(row);if(clusterResult) selectCluster(clusterResult.labels[row]);};
  const clusterControls={pinned:highlight,onHighlight:selectCluster,colorForCluster:colorDefault};
  function restoreHistory(record:AnalysisRecord){
    if(record.kind==="preprocess"){
      prep.restore(record.result as PrepSummary,dataset.id);setStep(1);setMode("guided");return;
    }
    if(record.kind==="graph"){
      const result=record.result as GraphResult,c=result.configuration;
      setGraphType(c.modality);setGraphK(c.k);setGraphView("local");setPaired(false);
      if(c.weights)setGraphWeights(c.weights);
      graphs.restore([result],JSON.stringify([{dataset:dataset.id,k:c.k,modality:c.modality,weights:c.weights??null}]));
      setMode("graph");return;
    }
    if(record.kind==="compare"){
      const result=record.result as Comparison,c=result.configuration as Config&{views:string[]};
      setCompareConfig({algorithm:c.algorithm,clusters:c.clusters,k:c.k,seed:c.seed});
      setViews(c.views);if(c.weights)setCompareWeights(c.weights);
      compare.restore(result,JSON.stringify({algorithm:c.algorithm,clusters:c.clusters,k:c.k,seed:c.seed,
        dataset:dataset.id,views:c.views,weights:c.weights??null}));
      setCompareView("spatial");setHistorical([]);setMode("compare");return;
    }
    const saved=record.result as ClusterResult,c=saved.configuration;
    setClusterConfig({algorithm:c.algorithm,clusters:c.clusters,k:c.k,seed:c.seed});
    setModel(c.modality);
    if(c.weights)setClusterWeights(c.weights);
    clusters.restore(saved,JSON.stringify({algorithm:c.algorithm,clusters:c.clusters,k:c.k,seed:c.seed,
      dataset:dataset.id,modality:c.modality,weights:c.weights??null}));
    setMode("clustering");
  }

  const displayFields=<>
    <NumericParameter label={t("Point size","点大小")} min={.5} max={1.8} step={.1} unit="×" value={size} onChange={setSize}/>
    <NumericParameter label={t("Point opacity","散点透明度")} min={20} max={100} step={5} unit="%" value={pointOpacity} onChange={setPointOpacity}/>
    {active==="graph"&&<>
      <NumericParameter label={t("Edge opacity","边透明度")} min={5} max={100} step={5} unit="%" value={edgeOpacity} onChange={setEdgeOpacity}/>
      <NumericParameter label={t("Edge width","边线宽度")} min={.6} max={3} step={.1} unit="px" value={edgeWidth} onChange={setEdgeWidth}/>
    </>}
  </>;

  const graphOptions=[
    ["local",t("Local Focus","局部聚焦")],["global",t("Overview · sampled edges","总览 · 连边抽样")],
    ["difference",t("Difference View","邻域差异")],["agreement",t("Neighborhood Agreement Map","全组织邻域一致性")],
    ["network",t("Network View","网络拓扑视图")],
  ] as const;
  function changeGraphView(value:string){
    const next=value as typeof graphView;
    if(next==="network"&&difference)setNetworkCompare(true);
    setGraphView(next);
  }

  const graphFields=<>
    <div data-guide="graph-type"><Field label={comparison?t("Graph A","图 A"):t("Graph type","图类型")}><select className="select-feature" value={graphType}
      onChange={e=>setGraphType(e.target.value as GraphType)}>
      {graphTypes.map(m=><option key={m} value={m}>{name(m)}</option>)}
    </select></Field></div>
    {comparison&&<Field label={t("Graph B","图 B")}><select className="select-feature" value={counterpart} onChange={e=>setGraphB(e.target.value)}>
      {graphTypes.filter(type=>type!==graphType).map(type=><option key={type} value={type}>{name(type)}</option>)}
    </select></Field>}
    <div data-guide="graph-k"><NumericParameter label={t("Neighbors (K)","邻居数 (K)")}
      hint={t("Outgoing neighbors per position. Overview shows an undirected edge sample.","每个位点的出邻居数。总览显示抽样后的无向边。")}
      min={3} max={30} value={graphK} onChange={setGraphK}/></div>
    {graphView==="agreement"&&<AgreementControls mode={agreementMode} setMode={setAgreementMode} range={agreementRange}
      setRange={setAgreementRange} show={showAgreementEdges} setShow={setShowAgreementEdges} ramp={metricRamp} setRamp={setAgreementRamp}/>}
    {comparison&&selected!==null&&<div className="graph-links">
      {graphView!=="difference"&&<button type="button" className="text-link" onClick={()=>setGraphView("difference")}>{t("Open Difference View","查看邻域差异")}</button>}
      {graphView!=="agreement"&&<button type="button" className="text-link" onClick={()=>setGraphView("agreement")}>{t("Open Agreement Map","查看一致性热图")}</button>}
      {!network&&<button type="button" className="text-link" onClick={()=>{setNetworkCompare(true);setGraphView("network");}}>{t("Open Network View","查看网络拓扑")}</button>}
    </div>}
    {graphModels.includes("Fusion")&&<Weight dataset={dataset} value={graphWeights} change={setGraphWeights} onGesture={setEditing}/>}
    <RunControl run={graphs.retry} disabled={offline} started={graphs.started} error={graphs.error}
      stale={graphs.stale} scheduled={graphs.scheduled} editing={editing&&graphs.stale}
      time={graphResults?.reduce((sum,g)=>sum+g.compute_ms,0)} cached={graphResults?.every(g=>g.cached)}/>
  </>;

  const clusterFields=<>
    <div data-guide="analysis-model"><Field label={t("Analysis modality","分析模态")}><select className="select-feature" value={model}
      onChange={e=>setModel(e.target.value as Model)}>
      {models.map(m=><option key={m} value={m}>{name(m)}</option>)}
    </select></Field></div>
    <ModelFields config={clusterConfig} change={setClusterConfig} onGesture={setEditing}/>
    {model==="Fusion"&&<Weight dataset={dataset} value={clusterWeights} change={setClusterWeights} onGesture={setEditing}/>}
    <RunControl disabled={offline} started={clusters.started} error={clusters.error} stale={clusters.stale}
      scheduled={clusters.scheduled} editing={editing&&clusters.stale}
      time={clusterResult?.compute_ms} cached={clusterResult?.cached} run={clusters.retry}/>
  </>;

  const compareFields=<>
    <ModelFields config={compareConfig} change={setCompareConfig} onGesture={setEditing}/>
    <fieldset className="compare-choices">
      <legend>{t("Comparison views","比较视图")} · {views.length}/3</legend>
      {models.map(m=><label className="analysis-check" key={m}>
        <input type="checkbox" checked={views.includes(m)}
          disabled={views.includes(m)?views.length===1:views.length===3}
          onChange={e=>setViews(e.target.checked?models.filter(id=>id===m||views.includes(id)):views.filter(id=>id!==m))}/>
        {name(m)}</label>)}
    </fieldset>
    {views.includes("Fusion")&&<Weight dataset={dataset} value={compareWeights} change={setCompareWeights} onGesture={setEditing}/>}
    <RunControl disabled={offline} started={compare.started} error={compare.error} stale={compare.stale}
      scheduled={compare.scheduled} editing={editing&&compare.stale}
      time={compareResult?.compute_ms} cached={compareResult?.cached}
      run={compare.retry}/>
  </>;

  const preprocessing=<>
    <p>{t("Inspect the retained features and reduction used for each full source matrix.",
      "查看每种完整源矩阵保留的特征及其降维方法。")}</p>
    <RunControl label={t("Prepare full matrices","准备完整矩阵")} disabled={offline}
      started={prep.started} error={prep.error} stale={false}
      time={prep.result?.value.compute_ms} cached={prep.result?.value.cached}
      run={()=>prep.run(dataset.id,(signal,progress)=>request<PrepSummary>("preprocess",signal,{dataset:dataset.id},data,progress))}/>
    {prep.result&&dataset.modalities.map(m=>{
      const item=prep.result!.value.modalities[m];
      const method = item.method==="peak_tfidf_lsi" ? t("Sparse peak TF-IDF and LSI","稀疏峰 TF-IDF 与 LSI")
        : item.method==="histone_depth_log_peak_svd" ? t("CUT&Tag depth scaling, log1p, variance, sparse SVD","CUT&Tag 深度归一、log1p、方差筛选、稀疏 SVD")
        : item.method==="clr_zscore" ? t("Per-position CLR, feature z-score","逐位点 CLR、按特征标准化")
        : item.method==="published_x_zscore" ? t("Published X, feature z-score","发布 X、按特征标准化")
          : t("Total scaling, log1p, variance filter, z-score","总量归一、log1p、方差筛选、标准化");
      return <div className="prep-modality" key={m}><b>{name(m)}</b><small>{method}</small>
        <Statistic label={t("Retained / source","保留 / 源特征")} value={item.selected_features+" / "+item.source_features.toLocaleString()}/>
        <Statistic label={(item.reduction??"PCA")+t(" dimensions"," 维度")} value={item.components}/>
        <Statistic label={t("Explained variance","解释方差")} value={(item.explained_fraction*100).toFixed(1)+"%"}/>
        {item.first_component_depth_pearson!=null&&<Statistic label={t("LSI 1 · depth r","LSI 1 · 深度 r")}
          value={item.first_component_depth_pearson.toFixed(3)+" · "+(item.dropped_first_component?t("excluded","剔除"):t("retained","保留"))}/>}
      </div>;
    })}
  </>;

  const visibleGraphs=graphResults?.slice(0,graphModels.length);
  const comparisonControls=(modality:string)=>({
    pinned:comparisonHighlights[modality]??null,
    onHighlight:(value:number|null)=>setComparisonHighlights(previous=>({...previous,[modality]:value})),
    onPreview:(value:number|null)=>setPreview(previous=>value!==null?{modality,id:value}:previous?.modality===modality?null:previous),
    colorForCluster:alignments[modality]?.color,
    matching:alignments[modality]?.matches,
  });
  let canvases;
  if (active==="graph") {
    const rendered=comparison||network?[visibleGraphs?.[0]]:visibleGraphs??[undefined];
    canvases=[
      ...rendered.map((graph,index)=><GraphPlot key={index} result={graph} global={graphView==="global"}
        difference={comparison} counterpart={comparison?visibleGraphs?.[1]:undefined} edgeOpacity={edgeOpacity/100}
        metric={agreementMetric} metricLegend={<AgreementLegend {...agreementLabels} ramp={metricRamp}/>}
        showLocal={graphView!=="agreement"||showAgreementEdges} edgeWidth={edgeWidth} {...props}
        emphasized={graphView==="agreement"?agreementFocus:undefined}/>),
      network&&<NetworkView key="network" a={visibleGraphs?.[0]} b={networkCompare?visibleGraphs?.[1]:undefined} comparing={networkCompare}
        selected={selected} select={index=>{setSelected(index);guideAction("network-spot");}} clear={()=>setSelected(null)}
        dataset={dataset} data={data}/>,
    ];
  } else if (active==="clustering" && clusterResult) {
    const emphasized=highlight===null?marked:new Set(data.spots.filter((_,i)=>clusterResult.labels[i]===highlight).map(spot=>spot[0]));
    const spatial=column?<section className="plot-panel analysis-plot"><div className="plot-header"><b>{column.name}</b><span>{t("Published X","发布矩阵 X")}</span></div>
      <Plot {...props} onSelect={pickSpot} onClear={()=>setSelected(null)} mod={column.modality} feature={column.name} valueOverride={column.values} emphasized={emphasized}/>
      <div className="plot-footer"><Legend values={column.values} mode="linear"/></div></section>:
      <ClusterPlot {...props} {...clusterControls} onSelect={pickSpot} onClear={()=>setSelected(null)} group={clusterResult} highlighted={highlight} emphasized={marked}/>;
    const umap=<ClusterPlot {...props} {...clusterControls} onSelect={pickSpot} onClear={()=>setSelected(null)} group={clusterResult} highlighted={highlight}
      emphasized={marked} coordinates={clusterResult.embedding} view={umapView} onView={setUmapView}/>;
    if(clusterView==="maps")canvases=<>{spatial}{umap}</>;
    else if(clusterView==="spatial")canvases=spatial;
    else if(clusterView==="umap")canvases=umap;
    else if(clusterView==="composition")canvases=<>{spatial}<CompositionChart {...chartProps} groups={[clusterResult]} positions={clusterResult.positions}
      onMark={ids=>{setMarked(new Set(ids));const row=clusterResult.positions.indexOf(ids[0]);if(row>=0)selectCluster(clusterResult.labels[row]);}}/></>;
    else canvases=<>{spatial}<FeatureChart inspector={feature} kind={clusterView} result={clusterResult} onCluster={selectCluster}
      openPicker={()=>{setRight(true);setPickerRequested(true);}}/></>;
  } else if (active==="compare" && compareResult) {
    const {algorithm, clusters: count}=compareResult.configuration;
    const caption=(algorithm==="kmeans"?"K-means":t("Spectral","谱聚类"))+" · "+count+t(" clusters"," 簇");
    const maps=(umap:boolean)=>groups.map(group=>{
      const controls=comparisonControls(group.modality);
      const coordinates=umap?embeddings.result?.value[group.modality]:undefined;
      if(umap&&!coordinates) return <div key={group.modality} className="chart-empty">{t("Waiting for UMAP…","正在等待 UMAP…")}</div>;
      return <ClusterPlot key={group.modality} group={group} highlighted={preview?.modality===group.modality?preview.id:controls.pinned}
        comparisonConfig={group.display?t("Saved result","历史结果"):caption} {...controls} {...props} emphasized={marked}
        coordinates={coordinates} view={umap?(compareCameras[group.modality]??origin):view}
        onView={umap?next=>setCompareCameras(current=>({...current,[group.modality]:next})):onView}/>;
    });
    const anchorGroup=groups[effectivePair[0]]??groups[0];
    const pairMap=<ClusterPlot {...props} group={anchorGroup} highlighted={null} emphasized={marked}
      comparisonConfig={t("Linked spatial view","联动空间图")} colorForCluster={i=>chartProps.color(anchorGroup,i)}/>;
    if(compareView==="sankey"&&groups.length>1)canvases=<>{pairMap}<SankeyChart {...chartProps}
      groups={pair&&pairChoice?effectivePair.map(index=>groups[index]):groups}/></>;
    else if(compareView==="overlap"&&partition)canvases=<>{pairMap}<OverlapChart {...chartProps} pair={effectivePair}/></>;
    else if(compareView==="composition")canvases=<>{pairMap}<CompositionChart {...chartProps}/></>;
    else if(compareView==="difference"&&partition){
      const categories=[t("Matched","匹配后一致"),t("Different","不同"),t("Unmatched","未匹配")];
      const categoryColors=["#24866b","#c26c3c","#969ca7"];
      canvases=<AnalysisPlot {...props} title={t("Spatial cluster difference","聚类空间差异")} subtitle={groupName(groups[effectivePair[0]])+" / "+groupName(groups[effectivePair[1]])}
        help={t("Colors show where labels agree after overlap matching. Click a position to inspect it.","颜色显示重合匹配后的分区一致性。点击位点可检查。")}
        layer={{kind:"metric",values:partition.difference,lo:0,hi:2,categories,categoryColors,title:t("After Hungarian matching","匈牙利匹配后")}}
        footer={<div className="difference-key">{categories.map((category,i)=><span key={category}><i style={{backgroundColor:categoryColors[i]}}/>{category}</span>)}</div>}/>;
    } else canvases=maps(compareView==="umap");
  } else {
    canvases=<AnalysisPlot {...props} layer={emptyLayer} title={t("Spatial positions","空间位点")}
      subtitle={t(...dataset.name)}
      footer={active==="dataset"||active==="preprocess"
        ? dataset.modalities.length>1?t("Verified paired positions","已验证配对位点"):t("Verified positions","已验证位点")
        : t("Results appear when analysis is ready","分析完成后显示结果")}/>;
  }
  const failed=activeCalculation?.error;
  const showResult=active==="graph"?!!graphResults:active==="clustering"?!!clusterResult:!!compareResult;
  if(activeCalculation&&!showResult&&(failed||health==="offline"||health==="timeout")){
    canvases=<EmptyAnalysis
      title={failed?t("Calculation could not finish","计算未能完成"):t("Analysis service unavailable","分析服务暂不可用")}
      details={t("You can still browse measured features and spatial positions in Explore.","可回到探索页面查看真实测量特征及空间位点。")}>
      <button type="button" className="btn secondary" onClick={failed&&!offline?activeCalculation.retry:retry}>
        {failed&&!offline?t("Retry analysis","重试分析"):t("Reconnect","重新连接")}</button>
      <button type="button" className="text-link" onClick={()=>setMode("explore")}>{labels.explore}</button>
    </EmptyAnalysis>;
  }

  const plotCount=active==="compare"&&compareResult?
    (["spatial","umap"].includes(compareView)?compareResult.results.length:compareView==="difference"?1:2)
    :(active==="clustering"&&clusterResult&&!["spatial","umap"].includes(clusterView))||
      (active==="graph"&&(network||!difference&&visibleGraphs?.length===2))?2:1;
  const title=guided?steps[step]:labels[mode];
  const nextAllowed=step===0 || (step===1&&!!prep.result) || (step===2&&!!graphs.result&&!graphs.stale) || (step===3&&!!clusters.result&&!clusters.stale);
  const selectedId=selected===null?null:data.spots[selected][0];

  function weightDescription(values: Record<string,number>) {
    return dataset.modalities.map(m=>name(m)+" "+percent(values[m])).join(" / ");
  }

  function parameters(result: Config) {
    return <div className="analysis-parameters">
      {result.algorithm==="kmeans"?"K-means":t("Spectral clustering","谱聚类")}
      {" · "}{t("Clusters","簇数")} {result.clusters}{" · "}{t("Seed","种子")} {result.seed}
      {result.algorithm==="spectral"&&" · K "+result.k}
    </div>;
  }

  function describeConfig(config: Record<string,unknown>) {
    const parts=[];
    if (typeof config.modality==="string") parts.push(name(config.modality));
    if (Array.isArray(config.views)) parts.push(config.views.map(name).join(" / "));
    if (config.algorithm==="kmeans"||config.algorithm==="spectral")
      parts.push(config.algorithm==="kmeans"?"K-means":t("Spectral","谱聚类"));
    if (typeof config.clusters==="number") parts.push(config.clusters+t(" clusters"," 簇"));
    if (typeof config.k==="number"&&(config.algorithm===undefined||config.algorithm==="spectral")) parts.push("K="+config.k);
    if (typeof config.seed==="number") parts.push(t("seed ","种子 ")+config.seed);
    if (config.weights) parts.push(weightDescription(config.weights as Record<string,number>));
    return parts.join(" · ");
  }

  const priorSummary=active==="graph"?graphResults?.map(result=>describeConfig(result.configuration)).join(" / ")
    :active==="clustering"&&clusterResult?describeConfig({...clusterResult.configuration})
      :active==="compare"&&compareResult?describeConfig(compareResult.configuration as unknown as Record<string,unknown>):undefined;
  const requestedSummary=active==="graph"?graphParams.map(describeConfig).join(" / ")
    :active==="clustering"?describeConfig(clusteringParams):active==="compare"?describeConfig(compareParams):undefined;
  const charts=[["maps",t("Spatial + UMAP","空间图与 UMAP")],["spatial",t("Spatial cluster map","空间聚类图")],
    ["umap","UMAP"],["heatmap",t("Feature Heatmap","特征热图")],["dot",t("Feature Dot Plot","特征气泡图")],
    ["ranking",t("Feature Ranking","代表特征排序")],["violin",t("Violin Plot","小提琴图")],
    ["box",t("Box Plot","箱线图")],["composition",t("Cluster Composition","聚类组成")]] as const;
  const comparisonCharts=[["spatial",t("Spatial comparison","空间比较")],["umap",t("UMAP comparison","UMAP 比较")],
    ["overlap",t("Overlap Heatmap","重合热图")],["sankey",t("Sankey Diagram","桑基图")],
    ["difference",t("Spatial Difference","空间差异")],["composition",t("Cluster Composition","聚类组成")]] as const;
  const visualChart=active==="clustering"&&!!clusterResult||active==="compare"&&!!compareResult;
  const titleName=(id:string)=>groups.find(group=>group.modality===id)?.display??name(id);
  function exportLabels() {
    const grouping=active==="compare"?groups:clusterResult?[clusterResult]:[];
    saveCsv(dataset.id+"-clusters",["dataset","position","x","y",...grouping.map(groupName)],
      data.spots.map(([id,x,y],i)=>[dataset.id,id,x,y,...grouping.map(group=>group.labels[i]+1)]));
  }
  const historyWidget=historyHost&&createPortal(<AnalysisHistory dataset={dataset} data={data} restore={restoreHistory}
    storageFailure={historyError} startAnalysis={()=>setMode("clustering")}
    compare={record=>{setHistorical(current=>[record,...current.filter(item=>item.id!==record.id)].slice(0,3));setMode("compare");}}/>,historyHost);
  if(active==="explore")return historyWidget;

  const graphLayout=active==="graph"&&(!difference||network)?<label className="analysis-check">
    <input type="checkbox" checked={network?networkCompare:paired}
      onChange={event=>network?setNetworkCompare(event.target.checked):setPaired(event.target.checked)}/>
    {network?t("Compare two local networks","比较两个局部网络"):t("Compare with spatial graph","与空间图并排比较")}
  </label>:null;
  const exports=active==="graph"&&visibleGraphs?.length?<><button className="text-link" onClick={()=>
    saveCsv(dataset.id+"-knn",["dataset","graph","k","from_position","to_position","distance"],
      visibleGraphs.flatMap(g=>g.neighbors.flatMap((neighbors,i)=>neighbors.map((j,index)=>[dataset.id,g.configuration.modality,
        g.configuration.k,g.positions[i],g.positions[j],g.distances[i][index]]))))}>{t("Export directed edges CSV","导出有向边 CSV")}</button>
    <button className="text-link" onClick={()=>saveJson(dataset.id+"-graphs",visibleGraphs.map(g=>({config:g.configuration,dataset:g.dataset_info,
      engine:g.engine_revision,statistics:g.statistics})))}>{t("Graph configuration JSON","图配置 JSON")}</button></>:visualChart?<>
      <button className="text-link" onClick={exportLabels}>{t("Labels CSV","标签 CSV")}</button>
      {active==="clustering"&&clusterResult&&<button className="text-link" onClick={()=>saveCsv(dataset.id+"-umap",["dataset","position","umap_1","umap_2","cluster"],
        clusterResult.positions.map((id,i)=>[dataset.id,id,...clusterResult.embedding[i],clusterResult.labels[i]+1]))}>UMAP CSV</button>}
      <button className="text-link" onClick={()=>saveJson(dataset.id+"-analysis",active==="compare"?
        {live:liveCompare?.configuration,saved:historical.map(item=>({configuration:item.result.configuration,engine:item.result.engine_revision})),
          data:compareResult?.dataset_info,agreement:compareResult?.agreement}:
        {configuration:clusterResult?.configuration,data:clusterResult?.dataset_info,engine:clusterResult?.engine_revision})}>
        {t("Configuration JSON","配置 JSON")}</button>
    </>:null;
  const toolbarModule=active==="graph"||active==="clustering"||active==="compare"?active:null;

  return <>
    {historyWidget}
    <div className="canvas-column analysis-canvas">
      <div className="canvas-title"><div><div className="kicker">
        {guided?<BookOpen size={13}/>:<Network size={13}/>}
        {guided ? t("GUIDED ANALYSIS","引导式分析") : t("SCIENTIFIC ANALYSIS","科学分析")}
      </div><h1>{title}</h1></div>
        <div className="analysis-title-actions">
          {activity&&activity.started!==null&&<div className="analysis-progress">
            <TaskFeedback elapsed={activeElapsed} task={activity.task} compact
              label={activity.task?undefined:t("Requesting local calculation","正在请求本地计算")}/>
            {requestedSummary&&<div className="config-trace">
              {activeCalculation?.stale&&priorSummary&&<span>{t("Showing","当前显示")} · {priorSummary}</span>}
              <span>{t("Requested","请求参数")} · {requestedSummary}</span>
            </div>}
          </div>}
        <button className="icon-btn" data-guide="inspector-toggle" aria-label={t("Toggle inspector","折叠或展开检查器")}
          aria-expanded={right} aria-controls="workspace-inspector" onClick={()=>setRight(!right)}>
          {right?<PanelRightClose size={17}/>:<PanelRightOpen size={17}/>}
        </button></div></div>
      {(health==="offline"||health==="timeout")&&<div className="analysis-offline" role="status">
        {health==="timeout"?t("Health check timed out.","服务健康检查超时。"):t("Analysis offline.","分析服务离线。")}{" "}
        {showResult?t("Showing the last valid result. Explore is available.","当前显示上次有效结果，探索可继续使用。"):
          t("Expression exploration is available.","表达探索仍可使用。")}
        <button className="text-link" onClick={retry}>{t("Retry connection","重试连接")}</button>
      </div>}
      {guided&&<ol className="analysis-steps">{steps.map((label,i)=><li key={i}
        aria-current={i===step?"step":undefined}><span>{i+1}</span>{label}</li>)}</ol>}
      {toolbarModule&&<WorkspaceToolbar module={toolbarModule}
        label={active==="graph"?t("Graph display","图显示"):undefined}
        value={active==="graph"?graphView:active==="compare"?compareView:clusterView}
        change={value=>active==="graph"?changeGraphView(value):active==="compare"?setCompareView(value as ComparisonView):setClusterView(value as typeof clusterView)}
        views={active==="graph"?graphOptions:active==="compare"?comparisonCharts.map(([value,label])=>[value,label,
          groups.length<2&&["overlap","sankey","difference"].includes(value)] as const):charts}
        layout={graphLayout} downloads={exports} display={displayFields}>
        {active==="compare"&&compareResult&&colorReference&&<PaletteControl mode={paletteMode} setMode={setPaletteMode}
          result={compareResult} reference={colorReference.modality} setReference={setReference} name={titleName}/>}
        {active==="compare"&&pairs.length>1&&["overlap","difference","sankey"].includes(compareView)&&<label>{t("Result pair","比较结果对")}
          <select className="select-feature" value={compareView==="sankey"&&!pair?-1:pairs.indexOf(pairChoice)} onChange={event=>{
            setPair(pairs[Number(event.target.value)]?.ids);setMarked(new Set());
          }}>
            {compareView==="sankey"&&<option value="-1">{t("All results","所有结果")}</option>}
            {pairs.map(({ids,index},i)=><option key={ids.join("|")} value={i}>{groupName(groups[index[0]])} / {groupName(groups[index[1]])}</option>)}
          </select></label>}
        {active==="compare"&&compareResult&&groups.length<2&&<button type="button" className="text-link" onClick={()=>setRight(true)}>
          {t("Add a result in Analysis settings","在分析设置中添加结果")}</button>}
        {active==="compare"&&compareResult&&compareView==="spatial"&&<ComparePublication groups={groups} name={groupName} color={chartProps.color}
          data={data} view={view} settings={{pointSize:size,opacity:pointOpacity/100}}/>}
        {active==="clustering"&&highlight!==null&&<button className="text-link" onClick={()=>selectCluster(null)}>{t("Clear cluster highlight","清除聚类高亮")}</button>}
        {active==="compare"&&historical.length>0&&<button className="text-link" onClick={()=>setHistorical([])}>{t("Remove saved comparisons","移除历史比较")}</button>}
        {marked.size>0&&<button className="text-link" onClick={()=>setMarked(new Set())}>{t("Clear linked selection","清除联动选择")} · {marked.size}</button>}
      </WorkspaceToolbar>}
      {active==="compare"&&compareView==="umap"&&embeddings.error&&<button className="text-link" onClick={embeddings.retry}>{t("Retry UMAP","重试 UMAP")}</button>}
      <div className={"plots analysis-plots "+(plotCount===3?"triple":plotCount===2?"double":"")} data-guide="canvas"
        data-guide-ready={active==="clustering"&&clusterResult&&!clusters.stale&&clusterResult.modality!=="Fusion"?"cluster-ready":
          active==="compare"&&compareResult&&!compare.stale?"compare-ready":undefined}>
        {canvases}
      </div>
      {active==="compare"&&compareResult&&<p className="cluster-palette-note">{paletteMode==="aligned"?t(
        "Colors are aligned by spot overlap with the reference result. This does not imply identical biological identities.",
        "颜色根据与参考结果的位点重合关系进行匹配，不代表生物学身份一致。",
      ):t("All views share a common color palette. Identical colors do not imply corresponding or biologically similar clusters across results.",
        "各视图使用统一色板。相同颜色不代表不同结果中的簇具有对应关系或生物学相似性。")}</p>}
      <div className="canvas-status">
        <RoiTools/>
        <span><Crosshair size={14}/>{selectedId??t("Click a position to inspect · Drag to pan","点击查看位点 · 拖动平移")}</span>
        {activeCalculation&&(activeCalculation.stale||activeCalculation.started!==null)&&<small role="status" className="canvas-calculation">
          {activeCalculation.error?t("Update failed · Previous result","更新失败 · 上次结果")
            :activeCalculation.started!==null?t("Updating…","正在更新…")
              :activeCalculation.stale?t("Previous result","上次结果"):null}
        </small>}
        {active==="clustering"&&clusterResult&&<small>{t("UMAP has its own axes and camera","UMAP 使用独立坐标轴与视野")}</small>}
      </div>
    </div>
    <div className="inspector-frame" id="workspace-inspector" inert={!right} aria-hidden={!right}>
      <aside className="inspector analysis-inspector" data-guide="inspector">
        <div className="inspector-title"><SlidersHorizontal size={16}/><b>{t("Analysis settings","分析设置")}</b></div>
        {health!=="ready"&&<section className="service-status" role="status">
          <b>{health==="checking"?t("Checking analysis service…","正在检查分析服务…"):health==="timeout"?
            t("Analysis health check timed out","分析服务健康检查超时"):t("Analysis service is not connected","分析服务未连接")}</b>
          {health!=="checking"&&<><p>{health==="offline"?t("Start the local FastAPI service, then reconnect. Expression exploration is available.",
            "启动本地 FastAPI 服务后重连。表达探索仍可使用。"):t("Retry the health check. The last valid result remains available.","可重试健康检查。上次有效结果仍可查看。")}</p>
            <button className="btn secondary" onClick={retry}>{t("Reconnect","重连")}</button></>}
        </section>}
        <section className="analysis-fields">
          <div className="kicker">{t(...dataset.name)}</div>
          {active==="graph"?graphFields:active==="clustering"?clusterFields:active==="compare"?compareFields:active==="preprocess"
            ?preprocessing:<>
              <p>{t("Choose a slice in the workspace toolbar.","在工作台工具栏选择切片。")}</p>
              <Statistic label={dataset.modalities.length>1?t("Paired positions","配对位点"):t("Measured positions","测量位点")} value={dataset.count.toLocaleString()}/>
              {dataset.modalities.map(m=><Statistic key={m} label={name(m)+" · "+t("source features","源特征")} value={dataset.dimensions[m].toLocaleString()}/>)}
              {dataset.source&&<a className="text-link" href={dataset.source}>{t("Dataset release","数据发布页")}</a>}
            </>}
        </section>
        {active==="graph"&&comparison&&visibleGraphs?.length===2&&selected!==null&&
          <DifferenceStats a={visibleGraphs[0]} b={visibleGraphs[1]} selected={selected} dataset={dataset}/>}
        {active==="graph"&&graphView==="agreement"&&agreement&&visibleGraphs?.[1]&&
          <AgreementStats a={visibleGraphs[0]} b={visibleGraphs[1]} values={agreement} dataset={dataset} data={data} labels={clusterResult?.labels}
            bin={agreementBin} selectBin={setAgreementBin}/>}
        {active==="graph"&&visibleGraphs?.map(g=><GraphStats key={g.configuration.modality} result={g} selected={selected} data={data} dataset={dataset}/>)}
        {active==="clustering"&&clusterResult&&<InspectorControls inspector={feature} dataset={dataset}
          cluster={highlight} result={clusterResult} onCluster={selectCluster}/>}
        {["graph","clustering","compare"].includes(active)&&<section><RoiManager dataset={dataset} data={data} labels={clusterResult?.labels} values={column?.values}/></section>}
        {active==="clustering"&&clusterResult&&<section className="analysis-summary">
          <div className="kicker">{t("Result configuration","结果配置")}</div>
          {parameters(clusterResult.configuration)}
          {clusterResult.configuration.weights&&<Statistic label={t("Fusion weights","融合权重")}
            value={weightDescription(clusterResult.configuration.weights)}/>}
          {clusterResult.spectral&&<Statistic label={t("Graph components","图连通分量")} value={clusterResult.spectral.components}/>}
          {!!clusterResult.warnings.length&&<p className="analysis-message">{clusterResult.warnings.includes("disconnected_graph")
            ?t("Spectral graph has multiple components.","谱聚类图包含多个连通分量。")
            :t("The algorithm reported a numerical warning.","算法报告数值警告。")}</p>}
          {selected!==null&&<Statistic label={t("Selected cluster","选中位点所属簇")} value={clusterResult.labels[selected]+1}/>}
          <ClusterLegend group={clusterResult} total={data.spots.length} highlighted={highlight} onHighlight={selectCluster}/>
        </section>}
        {active==="compare"&&compareResult&&<section className="analysis-summary">
          <div className="kicker">{t("Result configuration","结果配置")}</div>
          {parameters(compareResult.configuration)}
          {compareResult.configuration.weights&&<Statistic label={t("Fusion weights","融合权重")}
            value={weightDescription(compareResult.configuration.weights)}/>}
          {compareResult.results.map(group=>{
            const {pinned,...controls}=comparisonControls(group.modality);
            const alignment=alignments[group.modality];
            return <div className="prep-modality" key={group.modality}>
              <b>{groupName(group)}</b>
              {group.warnings.length>0&&<small>{t("Graph or numerical warning","图连通性或数值警告")}</small>}
              <ClusterLegend group={group} total={data.spots.length} highlighted={pinned} {...controls}/>
              {alignment&&colorReference&&<OverlapTable alignment={alignment} reference={groupName(colorReference)}/>}
            </div>;
          })}
          {compareResult.agreement.length>0&&<div className="kicker">{t("Clustering agreement","聚类结果一致性")}</div>}
          {compareResult.agreement.map(a=><Statistic key={a.left+a.right} label={name(a.left)+" / "+name(a.right)}
            value={"ARI "+a.ari.toFixed(2)+" · NMI "+a.nmi.toFixed(2)}/>)}
          <small>{t("Agreement between predicted partitions. No verified reference labels.","比较预测划分的一致性。当前无已验证参考标签。")}</small>
        </section>}
        {guided&&<section className="guided-controls">
          {step>0&&<button className="btn secondary" onClick={()=>setStep(step-1)}><ArrowLeft size={14}/>{t("Back","上一步")}</button>}
          {step===2&&<button className="btn secondary" onClick={()=>setStep(3)}>{t("Skip graph","跳过构图")}</button>}
          {step<4&&<button className="btn primary" disabled={!nextAllowed} onClick={()=>setStep(step+1)}>{t("Next","下一步")}<ArrowRight size={14}/></button>}
        </section>}
      </aside>
    </div>
  </>;
}

