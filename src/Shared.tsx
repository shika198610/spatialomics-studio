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
import { Legend, Plot, PlotTools, origin, defaultScales } from "./Plot";
import type { Slice, Modality } from "./data";
export const source = "https://zenodo.org/records/14591305";
export const license = "https://creativecommons.org/licenses/by/4.0/";
export const paper = "https://doi.org/10.1038/s41592-024-02316-4";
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
  mod,
  change,
}: {
  mod: Modality;
  change: (m: Modality) => void;
}) {
  const t = useText();
  return (
    <div className="segment">
      {(["RNA", "Protein"] as const).map((m) => (
        <button key={m} aria-pressed={m === mod} onClick={() => change(m)}>
          {m === "RNA" ? "RNA" : t("Protein", "蛋白质")}
        </button>
      ))}
    </div>
  );
}
export function Preview({ data }: { data: Slice }) {
  const t = useText(),
    [mod, setMod] = useState<Modality>("RNA"),
    [view, setView] = useState(origin);
  const feature = data.default[mod];
  return (
    <div className="instrument">
      <div className="instrument-head">
        <span className="inline">
          <Crosshair size={16} />
          {t("Spatial preview", "空间预览")}
        </span>
        <ModSwitch mod={mod} change={setMod} />
      </div>
      <div className="instrument-stage">
        <div className="stage-caption">
          <span className="status-dot" />
          {feature} <span className="dim">/ {t("expression", "表达")}</span>
        </div>
        <Plot
          data={data}
          mod={mod}
          feature={feature}
          view={view}
          onView={setView}
          dark
        />
        <div className="preview-tools">
          <PlotTools view={view} onView={setView} />
        </div>
      </div>
      <div className="instrument-foot">
        <span className="inline">
          <Layers3 size={14} />
          Human Lymph Node
        </span>
        <Legend
          mode={defaultScales[mod]}
          values={data.features[mod][feature]}
        />
      </div>
    </div>
  );
}
export function Stats({ data }: { data: Slice }) {
  const t = useText();
  const items = [
    [Scan, data.spots.length, t("Paired spatial spots", "配对空间位点")],
    [Dna, data.dimensions.RNA, t("RNA features in source", "源矩阵 RNA 特征")],
    [Fingerprint, data.dimensions.Protein, t("Protein features", "蛋白质特征")],
    [
      Layers3,
      Object.keys(data.features).length,
      t("Paired modalities", "配对模态"),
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
        SpatialOmics Studio <i>/</i> v0.1
      </span>
      <a href="#/methods">
        {t("Methods & references", "方法与参考文献")} <ArrowUpRight size={13} />
      </a>
    </footer>
  );
}
export function CatalogRow({ data }: { data: Slice }) {
  const t = useText();
  return (
    <a className="catalog-row" href="#/datasets">
      <div className="catalog-icon">
        <Database size={23} />
      </div>
      <div>
        <h3>Human Lymph Node</h3>
        <p>
          {t("Human lymphoid tissue", "人类淋巴组织")} <b>·</b> Visium CytAssist
        </p>
      </div>
      <span className="catalog-meta">RNA + {t("Protein", "蛋白质")}</span>
      <span className="catalog-meta">
        {data.spots.length.toLocaleString("en-US")} {t("spots", "个位点")}
      </span>
      <ArrowUpRight size={19} />
    </a>
  );
}
