import { useEffect, useState } from "react";
import { ArrowLeft, ArrowRight, BookOpen, Crosshair, Network, PanelRightClose, PanelRightOpen, SlidersHorizontal } from "lucide-react";
import {useModalityName, type Dataset} from "./datasets";
import type { Slice } from "./data";
import { useText } from "./i18n";
import { origin } from "./Plot";
import { AnalysisPlot, ClusterLegend, ClusterPlot, DifferenceStats, GraphPlot, GraphStats, Statistic } from "./AnalysisViews";
import { Field, ModelFields, RunControl, Weight, equalWeights, percent } from "./AnalysisControls";
import { NumericParameter } from "./NumericParameter";
import { OverlapTable, PaletteControl, useCompareColors, type PaletteMode } from "./CompareColors";
import { TaskFeedback, useElapsed } from "./TaskFeedback";
import {
  request, useAnalysisHealth, useAutomaticCalculation, useCalculation, type ClusterResult, type Comparison,
  type Config, type GraphResult, type GraphType, type Model, type PrepSummary, type WorkspaceMode,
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

export function AnalysisWorkspace({mode, dataset, data, size, setSize, right, setRight}: {
  mode:WorkspaceMode; dataset:Dataset; data:Slice; size:number; setSize:(value:number)=>void;
  right:boolean; setRight:(open:boolean)=>void;
}) {
  const t=useText(), labels=useWorkspaceLabels(), name=useModalityName(dataset);
  const models = [...dataset.modalities, ...(dataset.modalities.length>1?["Fusion"]:[])];
  const graphTypes = ["Spatial", ...models];
  const {health,retry}=useAnalysisHealth(mode!=="explore");
  const [step,setStep]=useState(0);
  const [model,setModel]=useState<Model>(dataset.modalities[0]);
  const [config,setConfig]=useState(defaults);
  const [weights,setWeights]=useState(()=>equalWeights(dataset.modalities));
  const [views,setViews]=useState(()=>[...dataset.modalities.slice(0,2),...(models.includes("Fusion")?["Fusion"]:[])]);
  const [graphType,setGraphType]=useState<GraphType>("Spatial");
  const [graphK,setGraphK]=useState(6);
  const [paired,setPaired]=useState(false);
  const [graphView,setGraphView]=useState<"local"|"global"|"difference">("local");
  const [graphB,setGraphB]=useState(dataset.modalities[0]);
  const [edgeOpacity,setEdgeOpacity]=useState(55);
  const [edgeWidth,setEdgeWidth]=useState(1.2);
  const [pointOpacity,setPointOpacity]=useState(100);
  const [editing,setEditing]=useState(false);
  const [selected,setSelected]=useState<number|null>(null);
  const [view,onView]=useState(origin);
  const [umapView,setUmapView]=useState(origin);
  const [highlight,setHighlight]=useState<number|null>(null);
  const [comparisonHighlights,setComparisonHighlights]=useState<Record<string,number|null>>({});
  const [preview,setPreview]=useState<{modality:string; id:number}|null>(null);
  const [paletteMode,setPaletteMode]=useState<PaletteMode>("shared");
  const [reference,setReference]=useState<string|null>(null);

  const guided=mode==="guided";
  const active=guided ? (["dataset","preprocess","graph","clustering","compare"] as const)[step] : mode;
  const steps=[t("Dataset","数据集"),t("Preprocessing","预处理"),t("Graph","图构建"),
    t("Clustering & fusion","聚类与融合"),t("Compare","结果比较")];
  const modelParams={...config,k:config.algorithm==="spectral"?config.k:6,dataset:dataset.id};
  const clusteringParams={...modelParams,modality:model,weights:model==="Fusion"?weights:null};
  const difference=graphView==="difference";
  const counterpart=graphB===graphType?graphTypes.find(type=>type!==graphType)!:graphB;
  const graphModels=difference?[graphType,counterpart]:paired?["Spatial",graphType==="Spatial"?dataset.modalities[0]:graphType]:[graphType];
  const graphParams=graphModels.map(modality=>({dataset:dataset.id,k:graphK,modality,weights:modality==="Fusion"?weights:null}));
  const compareParams={...modelParams,views,weights:views.includes("Fusion")?weights:null};
  const offline=health!=="ready";
  const prep=useCalculation<PrepSummary>();
  const graphs=useAutomaticCalculation(JSON.stringify(graphParams),active==="graph"&&!offline&&!editing,90,
    (signal,progress)=>Promise.all(graphParams.map(params=>request<GraphResult>("graph",signal,params,data,progress))));
  const clusters=useAutomaticCalculation(JSON.stringify(clusteringParams),active==="clustering"&&!offline&&!editing,220,
    (signal,progress)=>request<ClusterResult>("clustering",signal,clusteringParams,data,progress));
  const compare=useAutomaticCalculation(JSON.stringify(compareParams),active==="compare"&&!offline&&!editing,220,
    (signal,progress)=>request<Comparison>("compare",signal,compareParams,data,progress));
  const graphResults=graphs.result?.value, clusterResult=clusters.result?.value, compareResult=compare.result?.value;
  const {reference:colorReference,alignments}=useCompareColors(compareResult,paletteMode,reference);
  useEffect(()=>setHighlight(null),[clusterResult]);
  useEffect(()=>{setComparisonHighlights({});setPreview(null);},[compareResult]);
  useEffect(()=>{setEditing(false);setPreview(null);},[active]);
  const activeCalculation=active==="graph"?graphs:active==="compare"?compare:active==="clustering"?clusters:undefined;
  const activity=active==="preprocess"?prep:activeCalculation;
  const activeElapsed=useElapsed(activity?.started??null);
  if (active==="explore") return null;
  const props={dataset,data,selected,onSelect:setSelected,view,onView,size,opacity:pointOpacity/100};

  const displayFields=<details className="analysis-advanced display-fields">
    <summary>{t("Display settings","显示设置")}</summary>
    <NumericParameter label={t("Point size","点大小")} min={.5} max={1.8} step={.1} unit="×" value={size} onChange={setSize}/>
    <NumericParameter label={t("Point opacity","散点透明度")} min={20} max={100} step={5} unit="%" value={pointOpacity} onChange={setPointOpacity}/>
    {active==="graph"&&<>
      <NumericParameter label={t("Edge opacity","边透明度")} min={5} max={100} step={5} unit="%" value={edgeOpacity} onChange={setEdgeOpacity}/>
      <NumericParameter label={t("Edge width","边线宽度")} min={.6} max={3} step={.1} unit="px" value={edgeWidth} onChange={setEdgeWidth}/>
    </>}
  </details>;

  const graphFields=<>
    <Field label={difference?t("Graph A","图 A"):t("Graph type","图类型")}><select className="select-feature" value={graphType}
      onChange={e=>setGraphType(e.target.value as GraphType)}>
      {graphTypes.map(m=><option key={m} value={m}>{name(m)}</option>)}
    </select></Field>
    {difference&&<Field label={t("Graph B","图 B")}><select className="select-feature" value={counterpart} onChange={e=>setGraphB(e.target.value)}>
      {graphTypes.filter(type=>type!==graphType).map(type=><option key={type} value={type}>{name(type)}</option>)}
    </select></Field>}
    <NumericParameter label={t("Neighbors (K)","邻居数 (K)")} hint={t("Outgoing neighbors per position.","每个位点的出邻居数。")}
      min={3} max={30} value={graphK} onChange={setGraphK}/>
    <Field label={t("Graph display","图显示")}>
      <select className="select-feature" value={graphView} onChange={e=>setGraphView(e.target.value as typeof graphView)}>
        <option value="local">{t("Local Focus","局部聚焦")}</option>
        <option value="global">{t("Overview · sampled edges","总览 · 连边抽样")}</option>
        <option value="difference">{t("Difference View","邻域差异")}</option>
      </select>
    </Field>
    {!difference&&<label className="analysis-check"><input type="checkbox" checked={paired} onChange={e=>setPaired(e.target.checked)}/>
      {t("Compare with spatial graph","与空间图并排比较")}</label>}
    {graphModels.includes("Fusion")&&<Weight dataset={dataset} value={weights} change={setWeights} onGesture={setEditing}/>}
    {displayFields}
    <RunControl run={graphs.retry} disabled={offline} started={graphs.started} error={graphs.error}
      stale={graphs.stale} scheduled={graphs.scheduled} editing={editing&&graphs.stale}
      time={graphResults?.reduce((sum,g)=>sum+g.compute_ms,0)} cached={graphResults?.every(g=>g.cached)}/>
  </>;

  const clusterFields=<>
    <Field label={t("Analysis modality","分析模态")}><select className="select-feature" value={model}
      onChange={e=>setModel(e.target.value as Model)}>
      {models.map(m=><option key={m} value={m}>{name(m)}</option>)}
    </select></Field>
    <ModelFields config={config} change={setConfig} onGesture={setEditing}/>
    {model==="Fusion"&&<Weight dataset={dataset} value={weights} change={setWeights} onGesture={setEditing}/>}
    {displayFields}
    <RunControl disabled={offline} started={clusters.started} error={clusters.error} stale={clusters.stale}
      scheduled={clusters.scheduled} editing={editing&&clusters.stale}
      time={clusterResult?.compute_ms} cached={clusterResult?.cached} run={clusters.retry}/>
  </>;

  const compareFields=<>
    <ModelFields config={config} change={setConfig} onGesture={setEditing}/>
    <fieldset className="compare-choices">
      <legend>{t("Comparison views","比较视图")} · {views.length}/3</legend>
      {models.map(m=><label className="analysis-check" key={m}>
        <input type="checkbox" checked={views.includes(m)}
          disabled={views.includes(m)?views.length===1:views.length===3}
          onChange={e=>setViews(e.target.checked?models.filter(id=>id===m||views.includes(id)):views.filter(id=>id!==m))}/>
        {name(m)}</label>)}
    </fieldset>
    {views.includes("Fusion")&&<Weight dataset={dataset} value={weights} change={setWeights} onGesture={setEditing}/>}
    {displayFields}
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

  const visibleGraphs=graphResults?.slice(0,paired||difference?2:1);
  const comparisonControls=(modality:string)=>({
    pinned:comparisonHighlights[modality]??null,
    onHighlight:(value:number|null)=>setComparisonHighlights(previous=>({...previous,[modality]:value})),
    onPreview:(value:number|null)=>setPreview(previous=>value!==null?{modality,id:value}:previous?.modality===modality?null:previous),
    colorForCluster:alignments[modality]?.color,
  });
  let canvases;
  if (active==="graph") {
    const rendered=difference?[visibleGraphs?.[0]]:visibleGraphs??[undefined];
    canvases=rendered.map((graph,index)=><GraphPlot key={index} result={graph} global={graphView==="global"}
      difference={difference} counterpart={difference?visibleGraphs?.[1]:undefined} edgeOpacity={edgeOpacity/100}
      edgeWidth={edgeWidth} onClear={()=>setSelected(null)} {...props}/>);
  } else if (active==="clustering" && clusterResult) {
    canvases=<>
      <ClusterPlot {...props} group={clusterResult} highlighted={highlight}/>
      <ClusterPlot {...props} group={clusterResult} highlighted={highlight} coordinates={clusterResult.embedding}
        view={umapView} onView={setUmapView}/>
    </>;
  } else if (active==="compare" && compareResult) {
    const {algorithm, clusters: count}=compareResult.configuration;
    const caption=(algorithm==="kmeans"?"K-means":t("Spectral","谱聚类"))+" · "+count+t(" clusters"," 簇");
    canvases=compareResult.results.map(group=>{
      const controls=comparisonControls(group.modality);
      return <ClusterPlot key={group.modality} group={group} highlighted={preview?.modality===group.modality?preview.id:controls.pinned}
        comparisonConfig={caption} {...controls} {...props}/>;
    });
  } else {
    canvases=<AnalysisPlot {...props} layer={emptyLayer} title={t("Spatial positions","空间位点")}
      subtitle={t(...dataset.name)}
      footer={active==="dataset"||active==="preprocess"
        ? dataset.modalities.length>1?t("Verified paired positions","已验证配对位点"):t("Verified positions","已验证位点")
        : t("Results appear when analysis is ready","分析完成后显示结果")}/>;
  }

  const plotCount=active==="compare"&&compareResult?compareResult.results.length
    :(active==="clustering"&&clusterResult)||(active==="graph"&&!difference&&visibleGraphs?.length===2)?2:1;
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

  return <>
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
        <button className="icon-btn" aria-label={t("Toggle inspector","折叠或展开检查器")}
          aria-expanded={right} aria-controls="workspace-inspector" onClick={()=>setRight(!right)}>
          {right?<PanelRightClose size={17}/>:<PanelRightOpen size={17}/>}
        </button></div></div>
      {health==="offline"&&<div className="analysis-offline" role="status">
        {t("Analysis offline · Expression exploration is available.","分析离线 · 表达探索仍可使用。")}
        <button className="text-link" onClick={retry}>{t("Retry connection","重试连接")}</button>
      </div>}
      {guided&&<ol className="analysis-steps">{steps.map((label,i)=><li key={i}
        aria-current={i===step?"step":undefined}><span>{i+1}</span>{label}</li>)}</ol>}
      {active==="compare"&&compareResult&&colorReference&&<PaletteControl mode={paletteMode} setMode={setPaletteMode}
        result={compareResult} reference={colorReference.modality} setReference={setReference} name={name}/>}
      <div className={"plots analysis-plots "+(plotCount===3?"triple":plotCount===2?"double":"")}>
        {canvases}
      </div>
      {active==="compare"&&compareResult&&<p className="cluster-palette-note">{paletteMode==="aligned"?t(
        "Colors are aligned by spot overlap with the reference result. This does not imply identical biological identities.",
        "颜色根据与参考结果的位点重合关系进行匹配，不代表生物学身份一致。",
      ):t("All views share a common color palette. Identical colors do not imply corresponding or biologically similar clusters across results.",
        "各视图使用统一色板。相同颜色不代表不同结果中的簇具有对应关系或生物学相似性。")}</p>}
      <div className="canvas-status">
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
      <aside className="inspector analysis-inspector">
        <div className="inspector-title"><SlidersHorizontal size={16}/><b>{t("Analysis settings","分析设置")}</b></div>
        {health!=="ready"&&<section className="service-status" role="status">
          <b>{health==="checking"?t("Checking analysis service…","正在检查分析服务…"):t("Analysis service is not connected","分析服务未连接")}</b>
          {health==="offline"&&<><p>{t("Start the local FastAPI service, then reconnect. Expression exploration is available.",
            "启动本地 FastAPI 服务后重连。表达探索仍可使用。")}</p>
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
        {active==="graph"&&difference&&visibleGraphs?.length===2&&selected!==null&&
          <DifferenceStats a={visibleGraphs[0]} b={visibleGraphs[1]} selected={selected} dataset={dataset}/>}
        {active==="graph"&&visibleGraphs?.map(g=><GraphStats key={g.configuration.modality} result={g} selected={selected} data={data} dataset={dataset}/>)}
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
          <ClusterLegend group={clusterResult} total={data.spots.length} highlighted={highlight} onHighlight={setHighlight}/>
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
              <b>{name(group.modality)}</b>
              {group.warnings.length>0&&<small>{t("Graph or numerical warning","图连通性或数值警告")}</small>}
              <ClusterLegend group={group} total={data.spots.length} highlighted={pinned} {...controls}/>
              {alignment&&colorReference&&<OverlapTable alignment={alignment} reference={name(colorReference.modality)}/>}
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

