import { useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import {
  BookOpen,
  BoxSelect,
  Check,
  ChevronDown,
  Columns2,
  Crosshair,
  Database,
  GitCompareArrows,
  Layers3,
  MousePointer2,
  Network,
  PanelLeftClose,
  PanelLeftOpen,
  PanelRightClose,
  PanelRightOpen,
  Scan,
  Search,
  SlidersHorizontal,
} from "lucide-react";
import { Legend, Plot, PlotTools, origin, type DisplayScale } from "./Plot";
import { ModSwitch, SliceStatus } from "./Shared";
import { useSlice, type Modality, type Slice } from "./data";
import { useDatasets, workspaceHref, type Dataset, useModalityName } from "./datasets";
import { useText } from "./i18n";
import { SlidingIndicator } from "./SlidingIndicator";
import { AnalysisWorkspace, useWorkspaceLabels } from "./AnalysisWorkspace";
import { NumericParameter } from "./NumericParameter";
import type { WorkspaceMode } from "./analysisApi";

function FeaturePicker({
  names,
  current,
  change,
  placeholder,
}: {
  names: string[];
  current: string;
  change: (v: string) => void;
  placeholder?: string;
}) {
  const t = useText(),
    [open, setOpen] = useState(false),
    [query, setQuery] = useState(""),
    host = useRef<HTMLDivElement>(null),
    trigger = useRef<HTMLButtonElement>(null),
    input = useRef<HTMLInputElement>(null);
  const id = useId();
  const filtered = names
    .filter((n) => n.toLowerCase().includes(query.trim().toLowerCase()))
    .sort();
  useEffect(() => {
    if (!open) return;
    function outside(e: PointerEvent) {
      if (!host.current?.contains(e.target as Node)) setOpen(false);
    }
    document.addEventListener("pointerdown", outside);
    return () => document.removeEventListener("pointerdown", outside);
  }, [open]);
  useLayoutEffect(() => {
    if (open) input.current?.focus({ preventScroll: true });
  }, [open]);
  function select(name: string) {
    change(name);
    setOpen(false);
    trigger.current?.focus();
  }
  return (
    <div
      className="picker"
      ref={host}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) setOpen(false);
      }}
      onKeyDown={(e) => {
        if (open && e.key === "Escape") {
          setOpen(false);
          trigger.current?.focus();
        }
      }}
    >
      <button
        ref={trigger}
        className="select-feature"
        aria-expanded={open}
        aria-controls={id}
        aria-label={t("Choose feature", "选择特征")}
        onClick={() => {
          setQuery("");
          setOpen(!open);
        }}
      >
        {current}
        <ChevronDown size={15} />
      </button>
        <div className="picker-pop floating-surface" id={id}
          data-open={open} inert={!open} aria-hidden={!open}>
          <label>
            <Search size={15} />
            <input
              ref={input}
              aria-label={t("Search features", "搜索特征")}
              placeholder={placeholder??t("Search features…", "搜索特征…")}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && filtered.length) select(filtered[0]);
              }}
            />
          </label>
          <div>
            {filtered.length ? (
              filtered.map((n) => (
                <button key={n} onClick={() => select(n)}>
                  {n}
                  {current === n && <Check size={14} />}
                </button>
              ))
            ) : (
              <p>{t("No matching features", "没有匹配特征")}</p>
            )}
          </div>
        </div>
    </div>
  );
}
export function Workspace({ dataset }: { dataset: Dataset }) {
  const datasets=useDatasets();
  const t = useText(), labels=useWorkspaceLabels();
  const {data,error,retry,loading} = useSlice(dataset);
  const [multi, setMulti] = useState(false);
  const [left, setLeft] = useState(() => window.innerWidth > 1100);
  const [right, setRight] = useState(() => window.innerWidth > 720);
  const [size, setSize] = useState(1);
  const [mode,setMode] = useState<WorkspaceMode>("explore");
  const navigation = [
    ["explore", Crosshair], ["graph", Network], ["clustering", BoxSelect],
    ["compare", GitCompareArrows], ["guided", BookOpen],
  ] as const;
  return (
    <main className="workbench">
      <div className="workbar">
        <div className="work-breadcrumb">
          <Database size={15} />
          <select className="dataset-switch" aria-label={t("Dataset","数据集")} value={dataset.id}
            onChange={e => {const next = datasets.find(d=>d.id===e.target.value); if(next) location.hash=workspaceHref(next.id);}}>
            {datasets.map(d=><option value={d.id} key={d.id}>{t(...d.name)}</option>)}
          </select>
          <i>/</i>
          <b>{labels[mode]}</b>
        </div>
        {mode==="explore" && dataset.modalities.length>1 && <div className="layout-switch segment">
          <button aria-pressed={!multi} onClick={() => setMulti(false)}>
            <Scan size={14} />{t("Spatial view", "空间视图")}
          </button>
          <button aria-pressed={multi} onClick={() => setMulti(true)}>
            <Columns2 size={14} />{t("Multi-view", "多视图")}
          </button>
          <SlidingIndicator kind="segment" selected={multi} />
        </div>}
      </div>
      <div className={"workgrid " + (left ? "left-open " : "") + (right ? "right-open" : "")}>
        <aside className="rail" id="workspace-navigation">
          <button className="rail-toggle" aria-expanded={left} aria-controls="workspace-navigation"
            aria-label={t("Toggle navigation", "折叠或展开导航")}
            title={t("Toggle navigation", "折叠或展开导航")} onClick={() => setLeft(!left)}>
            {left ? <PanelLeftClose size={18} /> : <PanelLeftOpen size={18} />}
          </button>
          {navigation.map(([id,Icon])=><button key={id} type="button"
            className={"rail-item "+(mode===id?"active ":"")+(id==="guided"?"rail-guide":"")}
            aria-current={mode===id?"page":undefined} aria-label={labels[id]} title={labels[id]}
            onClick={()=>setMode(id)}><Icon size={17}/><span>{labels[id]}</span></button>)}
        </aside>
        {data ? <>
          {mode==="explore" && <ExploreContent key={dataset.id} dataset={dataset} data={data}
            multi={multi&&dataset.modalities.length>1} right={right} setRight={setRight} size={size} setSize={setSize}/>}
          <AnalysisWorkspace key={"analysis-"+dataset.id} mode={mode} dataset={dataset}
            data={data} right={right} setRight={setRight} size={size} setSize={setSize}/>
        </> : <div className="canvas-column"><SliceStatus dataset={dataset} loading={loading} error={error} retry={retry}/></div>}
      </div>
    </main>
  );
}

function ExploreContent({dataset,data,multi,right,setRight,size,setSize}: {
  dataset:Dataset; data:Slice; multi:boolean; right:boolean; size:number;
  setRight:(open:boolean)=>void; setSize:(value:number)=>void;
}) {
  const t=useText();
  const [mod,setMod]=useState<Modality>(dataset.modalities[0]);
  const [secondary,setSecondary]=useState<Modality>(dataset.modalities[1] ?? dataset.modalities[0]);
  const [features,setFeatures]=useState(data.default);
  const [view,setView]=useState(origin);
  const [opacity,setOpacity]=useState(100);
  const [selected,setSelected]=useState<number|null>(null);
  const [scales,setScales]=useState<Record<Modality, DisplayScale>>(
    Object.fromEntries(dataset.modalities.map(m=>[m,dataset.description[m].scale])),
  );
  const counterpart = secondary===mod ? dataset.modalities.find(m=>m!==mod)! : secondary;
  const visible = !multi ? [mod] : dataset.modalities.length===2 ? dataset.modalities : [mod,counterpart];
  const current = features[mod], spot = selected === null ? null : data.spots[selected];
  const modalityName = useModalityName(dataset);
  return (
      <>
        <div className="canvas-column">
          <div className="canvas-title">
            <div>
              <div className="kicker">
                <Crosshair size={13} />
                {t("EXPRESSION EXPLORER", "空间表达探索")}
              </div>
              <h1>
                {multi
                  ? t("Paired spatial views", "配对空间视图")
                  : dataset.description[mod].feature[0]==="Feature"?t("Spatial expression", "空间表达")
                    :t("Spatial peak signal", "空间峰信号")}
              </h1>
            </div>
            <button
              className="icon-btn"
              title={t("Toggle inspector", "折叠或展开检查器")}
              aria-label={t("Toggle inspector", "折叠或展开检查器")}
              aria-expanded={right}
              aria-controls="workspace-inspector"
              onClick={() => setRight(!right)}
            >
              {right ? (
                <PanelRightClose size={17} />
              ) : (
                <PanelRightOpen size={17} />
              )}
            </button>
          </div>
          <div className={"plots " + (multi ? "double" : "")}>
            {visible.map((m) => (
              <section className="plot-panel dataset-arrive" key={m}>
                <div className="plot-header">
                  <span>
                    <i />
                    {modalityName(m)}
                  </span>
                  <b>{features[m]}</b>
                </div>
                <Plot
                  mode={scales[m]}
                  data={data}
                  mod={m}
                  feature={features[m]}
                  selected={selected}
                  onSelect={setSelected}
                  size={size}
                  opacity={opacity/100}
                  view={view}
                  onView={setView}
                />
                <div className="plot-footer">
                  <Legend
                    mode={scales[m]}
                    values={data.features[m][features[m]]}
                  />
                </div>
              </section>
            ))}
          </div>
          <div className="canvas-status">
            <span>
              <MousePointer2 size={14} />
              {t("Drag to pan · Scroll to zoom", "拖动平移 · 滚轮缩放")}
            </span>
            <div className="inline">
              <small>{Math.round(view.k * 100)}%</small>
              <PlotTools view={view} onView={setView} />
            </div>
          </div>
        </div>
        <div className="inspector-frame" id="workspace-inspector" inert={!right} aria-hidden={!right}>
          <aside className="inspector">
            <div className="inspector-title">
              <SlidersHorizontal size={16} />
              <b>{t("Inspector", "检查器")}</b>
            </div>
            <section>
              <div className="kicker">
                <Layers3 size={13} />
                {t("EXPRESSION LAYER", "表达图层")}
              </div>
              <label>{t("Active modality", "当前模态")}</label>
              <ModSwitch dataset={dataset} mod={mod} change={setMod} />
              {multi&&dataset.modalities.length>2&&<label className="analysis-field">
                <span>{t("Compare modality","对照模态")}</span>
                <select className="select-feature" value={counterpart} onChange={e=>setSecondary(e.target.value)}>
                  {dataset.modalities.filter(m=>m!==mod).map(m=><option key={m} value={m}>{modalityName(m)}</option>)}
                </select>
              </label>}
              <label>{t(...dataset.description[mod].feature)}</label>
              <FeaturePicker
                key={mod}
                current={current}
                names={Object.keys(data.features[mod])}
                placeholder={dataset.description[mod].feature[0]==="Feature"?undefined:t("Search genomic intervals…","搜索基因组区间…")}
                change={(f) => setFeatures({ ...features, [mod]: f })}
              />
              <small>
                {Object.keys(data.features[mod]).length}{" "}
                {t("available features", "个可选特征")}{" · "}{t(...dataset.description[mod].measurement)}
              </small>
            </section>
            <section>
              <div className="kicker">{t("DISPLAY", "显示")}</div>
              <NumericParameter label={t("Point size","点大小")} sliderId="point-size"
                min={.5} max={1.8} step={.1} unit="×" value={size} onChange={setSize}/>
              <NumericParameter label={t("Point opacity","散点透明度")}
                min={20} max={100} step={5} unit="%" value={opacity} onChange={setOpacity}/>
              <div className="property">
                <span>{t("Color scale", "色阶")}</span>
                <b>Viridis</b>
              </div>
              <label htmlFor="color-transform">
                {t("Display transform", "显示变换")}
              </label>
              <select
                id="color-transform"
                className="select-feature"
                value={scales[mod]}
                onChange={(e) =>
                  setScales({
                    ...scales,
                    [mod]: e.target.value as "linear" | "log",
                  })
                }
              >
                <option value="log">ln(1 + X)</option>
                <option value="linear">{t("Linear", "线性")} · X</option>
              </select>
            </section>
            <section className="spot-details">
              <div className="kicker">
                <Crosshair size={13} />
                {t("SPOT DETAILS", "位点详情")}
              </div>
              {spot && selected !== null ? (
                <>
                  <strong>{spot[0]}</strong>
                  <div className="property">
                    <span>x, y</span>
                    <b>
                      {spot[1]}, {spot[2]}
                    </b>
                  </div>
                  {(multi ? visible : [mod]).map((m) => (
                    <div className="property" key={m}>
                      <span>
                        {modalityName(m)} · {features[m]}
                      </span>
                      <b>{data.features[m][features[m]][selected]}</b>
                    </div>
                  ))}
                  <small>
                    {t("Published matrix values (X)", "发布矩阵数值（X）")}
                  </small>
                  <button className="clear" onClick={() => setSelected(null)}>
                    {t("Clear selection", "清除选择")}
                  </button>
                </>
              ) : (
                <p>
                  {t(
                    "Select a spot to inspect its ID, coordinates, and expression.",
                    "点击画布中的位点，查看 ID、坐标与表达值。",
                  )}
                </p>
              )}
            </section>
            <div className="inspector-end">
              {data.spots.length.toLocaleString("en-US")}{" "}
              {t("paired spots", "个配对位点")}
            </div>
          </aside>
        </div>
      </>
  );
}
