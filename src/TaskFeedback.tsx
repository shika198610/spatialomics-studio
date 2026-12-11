import {useEffect,useState} from "react";
import type {TaskState} from "./analysisApi";
import {useText} from "./i18n";

export function useElapsed(started: number|null) {
  const [now,setNow]=useState(Date.now);
  useEffect(()=>{
    if (started===null) return;
    setNow(Date.now());
    const interval=window.setInterval(()=>setNow(Date.now()),200);
    return ()=>window.clearInterval(interval);
  },[started]);
  return started===null?0:Math.max(0,now-started);
}

export function useStageName() {
  const t=useText();
  const phases: Record<string,[string,string]>={
    queued:["Waiting for the local worker","等待本地计算"], verifying:["Verifying inputs","正在核验输入"],
    load_source:["Reading source matrix","正在读取源矩阵"], prepare:["Preprocessing matrix","正在预处理矩阵"],
    pca:["Preprocessing and PCA","正在预处理并运行 PCA"], lsi:["TF-IDF and LSI","正在运行 TF-IDF 与 LSI"],
    svd:["Preprocessing and sparse SVD","正在预处理并运行稀疏 SVD"], audit:["Verifying source metadata","正在核验源数据元信息"],
    fusion:["Combining modality representations","正在融合组学表示"], graph:["Preparing neighbor graph","正在准备邻居图"],
    knn:["Finding exact neighbors","正在搜索精确邻居"], graph_statistics:["Assembling graph and statistics","正在汇总图结构与统计"],
    cluster:["Preparing clustering","正在准备聚类"], kmeans:["Fitting K-means","正在运行 K-means"],
    spectral:["Fitting spectral clustering","正在运行谱聚类"], embedding:["Preparing embedding","正在准备降维可视化"],
    umap:["Fitting UMAP","正在运行 UMAP"], agreement:["Comparing cluster results","正在比较聚类结果"],
    cache:["Reusing cached result","正在复用缓存结果"], validating_file:["Validating H5AD file","正在核验 H5AD 文件"],
    aligning:["Checking coordinates and paired positions","正在核验坐标与位点配对"],
    preview:["Creating the browser panel and preview","正在生成浏览面板与预览图"], registering:["Registering the dataset","正在注册数据集"],
    feature_statistics:["Summarizing sparse source features","正在汇总稀疏源矩阵"], feature_ranking:["Ranking descriptive feature differences","正在排序特征差异"],
    feature_values:["Reading published feature values","正在读取发布特征值"],
  };
  return (name?:string)=>t(...(phases[name??""]??["Calculating locally","正在本机计算"]));
}

export function TaskFeedback({label,elapsed,task,value,unit,detail,compact}: {
  label?:string;elapsed:number;task?:TaskState; value?:[number,number]; unit?:string; detail?:string; compact?:boolean;
}) {
  const t=useText(), stageName=useStageName();
  const fraction=value??task?.items;
  const complete=fraction&&fraction[1]>0?Math.min(100,Math.round(fraction[0]*100/fraction[1])):undefined;
  const stage=label??stageName(task?.stage);
  return <div className={"task-feedback"+(compact?" task-compact":"")} role="status">
    <div className="task-label"><span>{stage}{task?.detail?" · "+task.detail:""}</span><time aria-hidden="true">{(elapsed/1000).toFixed(1)} s</time></div>
    <div className="task-track" role="progressbar" aria-label={stage} aria-valuenow={complete}>
      <span style={complete===undefined?undefined:{width:`${complete}%`}}/>
    </div>
    {(detail||complete!==undefined||task?.total!=null)&&<div className="task-detail">
      {detail&&<span>{detail}</span>}
      {complete!==undefined&&<span>{complete}%{unit?" · "+unit:task?.items?t(" · neighbor rows"," · 邻居行数"):""}</span>}
      {task?.total!=null&&<span>{task.completed}/{task.total} {t("stages complete","阶段已完成")}</span>}
    </div>}
  </div>;
}
