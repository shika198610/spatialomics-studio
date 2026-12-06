import {
  ArrowRight,
  ArrowUpRight,
  Crosshair,
  Layers3,
  Scan,
  Database,
  Dna,
  Fingerprint,
} from "lucide-react";
import { useState } from "react";
import { useText } from "./i18n";
import { Legend, Plot, PlotTools, origin } from "./Plot";
import type { Slice, Modality, SliceLoad } from "./data";
import {TaskFeedback,useElapsed} from "./TaskFeedback";
import {type Dataset,releaseVersion,useDatasets,useModalityName} from "./datasets";
import { SlidingIndicator } from "./SlidingIndicator";
export function Brand() {
  return (
    <a className="brand" href="#/">
      <img src="./mark.svg" width="33" height="33" alt="" />
      <span>
        SpatialOmics <em>Studio</em>
      </span>
    </a>
  );
}
export function ModSwitch({
  dataset,
  mod,
  change,
}: {
  dataset: Dataset;
  mod: Modality;
  change: (m: Modality) => void;
}) {
  const t = useText(), name = useModalityName(dataset);
  if (dataset.modalities.length === 1) return <span className="single-modality">{name(mod)}</span>;
  if (dataset.modalities.length > 3) {
    return <select className="modality-select" aria-label={t("Active modality","当前模态")}
      value={mod} onChange={event=>change(event.target.value)}>
      {dataset.modalities.map(m=><option key={m} value={m}>{name(m)}</option>)}
    </select>;
  }
  return (
    <div className="segment">
      {dataset.modalities.map((m) => (
        <button key={m} aria-pressed={m === mod} onClick={() => change(m)}>
          {name(m)}
        </button>
      ))}
      <SlidingIndicator kind="segment" selected={mod} />
    </div>
  );
}
export function Preview({ data, dataset }: { data: Slice; dataset: Dataset }) {
  const t = useText(),
    [mod, setMod] = useState<Modality>(dataset.modalities[0]),
    [view, setView] = useState(origin);
  const feature = data.default[mod];
  return (
    <div className="instrument">
      <div className="instrument-head">
        <span className="inline">
          <Crosshair size={16} />
          {t("Spatial preview", "空间预览")}
        </span>
        <ModSwitch dataset={dataset} mod={mod} change={setMod} />
      </div>
      <div className="instrument-stage">
        <div className="stage-caption">
          <span className="status-dot" />
          {feature} <span className="dim">/ {t("expression", "表达")}</span>
        </div>
        <div className="preview-data dataset-arrive" key={mod}>
          <Plot
            data={data}
            mod={mod}
            feature={feature}
            view={view}
            onView={setView}
            mode={dataset.description[mod].scale}
            dark
          />
        </div>
        <div className="preview-tools">
          <PlotTools view={view} onView={setView} />
        </div>
      </div>
      <div className="instrument-foot">
        <span className="inline">
          <Layers3 size={14} />
          {t(...dataset.name)}
        </span>
        <Legend
          mode={dataset.description[mod].scale}
          values={data.features[mod][feature]}
        />
      </div>
    </div>
  );
}
export function Stats() {
  const t = useText();
  const datasets=useDatasets();
  const items = [
    [Scan, datasets.filter(d=>d.modalities.length>1).reduce((n,d)=>n+d.count,0), t("Paired spatial spots", "配对空间位点")],
    [Dna, datasets.length, t("Measured tissue sections", "实测组织切片")],
    [Fingerprint, new Set(datasets.map(d=>d.assay)).size, t("Assay technologies", "检测技术")],
    [
      Layers3,
      new Set(datasets.flatMap(d=>d.modalities)).size,
      t("Registered modalities", "已注册模态"),
    ],
  ] as const;
  return (
    <div className="stats">
      {items.map(([Icon, num, label]) => (
        <div key={label}>
          <div>
            <Icon size={16} />
            <span>{label}</span>
          </div>
          <strong>{num.toLocaleString("en-US")}</strong>
        </div>
      ))}
    </div>
  );
}
export function WorkspaceLink() {
  const t = useText();
  return (
    <a className="btn primary" href="#/workspace">
      {t("Launch workspace", "进入工作台")} <ArrowRight size={16} />
    </a>
  );
}
export function Foot() {
  const t = useText();
  return (
    <footer>
      <span>
        SpatialOmics Studio <i>/</i> {releaseVersion}
      </span>
      <a href="#/methods">
        {t("Methods & references", "方法与参考文献")} <ArrowUpRight size={13} />
      </a>
    </footer>
  );
}
export function CatalogRow({ dataset }: { dataset: Dataset }) {
  const t = useText(), name = useModalityName(dataset);
  return (
    <a className="catalog-row" href={"#/datasets/" + dataset.id}>
      <div className="catalog-icon">
        <Database size={23} />
      </div>
      <div>
        <h3>{t(...dataset.name)}</h3>
        <p>
          {t(...dataset.tissue)} <b>·</b> {dataset.assay}
        </p>
      </div>
      <span className="catalog-meta">{dataset.modalities.map(name).join(" + ")}</span>
      <span className="catalog-meta">
        {dataset.count.toLocaleString("en-US")} {t("spots", "个位点")}
      </span>
      <ArrowUpRight size={19} />
    </a>
  );
}

export function SliceStatus({error,retry,dataset,loading}:{error:boolean;retry:()=>void;dataset:Dataset;loading?:SliceLoad}) {
  const t=useText();
  const elapsed=useElapsed(error?null:loading?.started??null);
  return <div className="slice-status"><div className="slice-progress">
    <div className="kicker"><Database size={15}/>{t("TISSUE SECTION","组织切片")}</div>
    <h1>{t(...dataset.name)}</h1>
    {error ? <div role="status">
    <p>{t("Could not read the slice. Check the data file and retry.","无法读取切片，请检查数据文件并重试。")}</p>
    <button className="btn secondary" onClick={retry}>{t("Retry","重试")}</button>
    </div> : <TaskFeedback label={loading?.phase==="validate"?t("Checking slice data","正在核对切片数据"):t("Loading tissue section…","正在读取切片…")}
      elapsed={elapsed} value={loading?.phase==="download"&&loading.total?[loading.bytes,loading.total]:undefined}
      detail={loading?.bytes?`${(loading.bytes/1048576).toFixed(2)} MiB${loading.total?" / "+(loading.total/1048576).toFixed(2)+" MiB":""}`:undefined}/>}
  </div></div>;
}
