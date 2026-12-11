import { useEffect, useState, type ReactNode } from "react";
import { Play } from "lucide-react";
import { useText } from "./i18n";
import type { Algorithm, Config, RequestError, Weights } from "./analysisApi";
import { useModalityName, type Dataset } from "./datasets";
import { NumericParameter } from "./NumericParameter";
import { publicDemo } from "./deployment";

export function Field({label, children}: {label: string; children: ReactNode}) {
  return <label className="analysis-field"><span>{label}</span>{children}</label>;
}

export function equalWeights(modalities: string[]): Weights {
  return Object.fromEntries(modalities.map(m=>[m,1/modalities.length]));
}

export function percent(value: number) {
  return (value*100).toLocaleString("en-US",{maximumFractionDigits:1})+"%";
}

export function Weight({dataset, value, change, onGesture}: {
  dataset: Dataset; value: Weights; change: (weights: Weights)=>void; onGesture?: (active:boolean)=>void;
}) {
  const t = useText(), name = useModalityName(dataset);
  const modes=dataset.modalities;

  function shift(modality: string, target: number) {
    const rest=modes.filter(m=>m!==modality);
    const total=rest.reduce((sum,m)=>sum+value[m],0);
    change(Object.fromEntries(modes.map(m=>[m,m===modality?target:
      (1-target)*(total>0?value[m]/total:1/rest.length)])));
  }

  // A single slider suffices for a pair; larger configurations expose every block.
  const sliders=modes.length===2?modes.slice(0,1):modes;
  return <div className="weight-control" data-guide="weights">
    {sliders.map(m=><NumericParameter key={m} label={t(name(m)+" weight",name(m)+" 权重")}
      min={0} max={100} unit="%" value={Math.round(value[m]*100)} onGesture={onGesture}
      onChange={next=>shift(m,next/100)}/>)}
    <div className="weight-values">{modes.map(m=><b key={m}>{name(m)} {percent(value[m])}</b>)}</div>
    <div className="weight-presets">
      <button type="button" aria-pressed={modes.every(m=>Math.abs(value[m]-1/modes.length)<1e-9)}
        onClick={()=>change(equalWeights(modes))}>{t("Balanced","等权重")}</button>
      {modes.map(m=><button key={m} type="button" aria-pressed={value[m]===1}
        onClick={()=>shift(m,1)}>{t(name(m)+" only","仅"+name(m))}</button>)}
    </div>
  </div>;
}

export function ModelFields({config, change, onGesture}: {
  config: Config; change:(config: Config)=>void; onGesture:(active:boolean)=>void;
}) {
  const t=useText();
  return <>
    <Field label={t("Algorithm","算法")}>
      <select className="select-feature" value={config.algorithm}
        onChange={e=>change({...config, algorithm: e.target.value as Algorithm})}>
        <option value="kmeans">K-means</option>
        <option value="spectral" disabled={publicDemo}>{publicDemo?t("Spectral clustering · local edition","谱聚类 · 本地版"):t("Spectral clustering","谱聚类")}</option>
      </select>
    </Field>
    <div data-guide="clusters"><NumericParameter label={t("Clusters","聚类数量")} min={2} max={15} value={config.clusters}
      hint={t("Sets the number of groups the algorithm will assign.","设置算法将划分的组数。")}
      onChange={clusters=>change({...config,clusters})} onGesture={onGesture}/></div>
    <details className="analysis-advanced">
      <summary>{t("Advanced parameters","高级参数")}</summary>
      <NumericParameter label={t("Random seed","随机种子")} min={0} max={2147483647} value={config.seed}
        hint={t("Reuse the seed and settings to reproduce initialization.","复用同一随机种子和配置可复现初始化。")}
        slider={false} onChange={seed=>change({...config,seed})}/>
      {config.algorithm==="spectral" && <NumericParameter label={t("Spectral neighbors (K)","谱聚类邻居数 (K)")}
        hint={t("Neighbors used to build the affinity graph.","用于构建相似度图的邻居数。")}
        min={3} max={30} value={config.k} onChange={k=>change({...config,k})} onGesture={onGesture}/>}
    </details>
  </>;
}

export function useErrorMessage() {
  const t=useText();
  return (code: string) => ({
    offline: t("Analysis service is not connected.","分析服务未连接。"),
    source_missing: publicDemo?t("Full matrices are temporarily unavailable.","完整矩阵暂不可用。"):
      t("Full matrices are missing. Run scripts/download_data.py.","缺少完整矩阵。请运行 scripts/download_data.py。"),
    server_busy: t("The analysis service is busy. Please retry shortly.","分析服务繁忙，请稍后重试。"),
    compute_timeout: t("The calculation exceeded the service time limit.","计算超过服务时间限制。"),
    server_unavailable: t("The analysis service is temporarily unavailable.","分析服务暂不可用。"),
    algorithm_unavailable: t("Spectral clustering is available in the full local edition.","谱聚类可在本地完整版使用。"),
    source_invalid: t("Source verification failed. Check the release files and checksums.","源数据核验失败。请检查发布文件与摘要。"),
    disconnected_graph: t("More graph components than requested clusters. Increase K or the cluster count.","图的连通分量多于目标簇数。请增大 K 或聚类数量。"),
    clustering_failed: t("Clustering failed with these parameters.","当前参数下聚类失败。"),
    embedding_failed: t("UMAP could not compute finite coordinates.","UMAP 未能得到有限坐标。"),
    position_mismatch: t("Returned position IDs differ from the displayed slice.","返回位点 ID 与当前切片不一致。"),
    invalid_parameters: t("Check the analysis parameters.","请检查分析参数。"),
    invalid_weights: t("Use finite nonnegative weights with a positive total.","请使用有限且非负的权重，且至少一个权重为正。"),
    unsupported_modality: t("This omics type has no registered analysis adapter.","该组学类型尚无分析适配器。"),
    unsupported_processing: t("The source preprocessing policy is unsupported for this adapter.","该适配器不支持当前源数据处理状态。"),
    unknown_modality: t("A selected modality is absent from this dataset.","所选模态不在当前数据集中。"),
    invalid_views: t("Choose distinct comparison views.","请选择不同的比较视图。"),
    invalid_k: t("K must be smaller than the number of positions.","K 必须小于位点数。"),
    degenerate_features: t("The input has no usable variance for this analysis.","输入缺少本分析所需的变异。"),
  } as Record<string,string>)[code] ?? t("The analysis failed. Check the service and parameters.","分析失败。请检查服务与参数。");
}

export function RunControl({label, run, disabled, started, error, time, cached, stale, scheduled, editing}: {
  label?: string; run: () => void; disabled: boolean; started: number|null;
  error?: RequestError; time?: number; cached?: boolean; stale: boolean; scheduled?: boolean; editing?: boolean;
}) {
  const t=useText(), describe=useErrorMessage();
  const [now,setNow]=useState(0);
  useEffect(()=>{
    if (started === null) return;
    setNow(Date.now());
    const id=window.setInterval(()=>setNow(Date.now()),250);
    return ()=>window.clearInterval(id);
  },[started]);
  const state = started !== null ? t("Updating…","正在更新…") : error ? t("Failed","计算失败")
    : editing ? t("Updates after release","松开后更新") : scheduled ? t("Update queued","等待更新")
    : time !== undefined ? t("Completed","已完成") : t("Ready","就绪");
  return <div className="analysis-run">
    {(label||error)&&<button className="btn primary" type="button" onClick={run} disabled={disabled||started!==null}>
      <Play size={14}/>{label??t("Retry analysis","重试分析")}
    </button>}
    <div className="calculation-status" role="status">
      <b>{state}</b>
      {started !== null ? <span>{(Math.max(0,now-started)/1000).toFixed(1)} s</span>
        : time !== undefined && <span>{(time/1000).toFixed(2)} s{cached ? t(" · cached run"," · 缓存结果") : ""}</span>}
    </div>
    {stale && <p className="analysis-message">{t("Displayed result uses an earlier configuration.","当前显示的是上一次配置的结果。")}</p>}
    {error && <p className="analysis-message error" role="alert">{describe(error.code)}</p>}
  </div>;
}

