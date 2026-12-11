import {Activity,useEffect,useId,useLayoutEffect,useMemo,useRef,useState} from "react";
import {
  BookOpen,
  BoxSelect,
  Check,
  ChevronDown,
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
  Maximize2,
  Minimize2,
  Search,
  SlidersHorizontal,
} from "lucide-react";
import { displayValue,Legend, Plot, PlotTools, origin, type DisplayScale,type View } from "./Plot";
import { ModSwitch, SliceStatus } from "./Shared";
import { useSlice, type Modality, type Slice } from "./data";
import { useDatasets, workspaceHref, type Dataset, useModalityName } from "./datasets";
import { useText } from "./i18n";
import { AnalysisWorkspace, useWorkspaceLabels } from "./AnalysisWorkspace";
import { NumericParameter } from "./NumericParameter";
import type { WorkspaceMode } from "./analysisApi";
import {LinkControl,RoiManager,RoiProvider,RoiTools,useRoi} from "./ROI";
import {saveCsv} from "./exportFiles";
import {GuideInvitation,guideAction,useGuide} from "./Guide";
import {exampleCenter,validExample,type AnalysisExample} from "./analysisExamples";
import {positionVersion} from "./spatialSelection";
import {InfoTip,WorkspaceToolbar} from "./WorkspaceToolbar";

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
      className="picker" data-guide="expression-feature"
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
function initialMode(entry?:string|null):WorkspaceMode{
  return entry==="graph"||entry==="clustering"||entry==="compare"||entry==="guided"?entry:"explore";
}

type WorkspaceProps={dataset:Dataset;entry?:string|null;example?:AnalysisExample};
export function Workspace({dataset,entry,example}:WorkspaceProps){
  const [visited,setVisited]=useState<Record<string,WorkspaceProps>>({});
  const id=dataset.id+(example?"|"+example.id:"");
  useEffect(()=>setVisited(previous=>({...previous,[id]:{dataset,entry,example}})),[id,dataset,entry,example]);
  return Object.entries({...visited,[id]:{dataset,entry,example}}).map(([key,props])=>
    <Activity key={key} mode={id===key?"visible":"hidden"}><WorkspaceSession {...props}/></Activity>);
}

function WorkspaceSession({dataset,entry,example}:WorkspaceProps){
  const datasets=useDatasets();
  const t = useText(), labels=useWorkspaceLabels();
  const {data,error,retry,loading} = useSlice(dataset);

  const [left, setLeft] = useState(() => window.innerWidth > 1100);
  const [right, setRight] = useState(() => window.innerWidth > 720);
  const [mode,setMode] = useState<WorkspaceMode>(()=>initialMode(entry));
  const verified=useMemo(()=>example&&data&&validExample(example,data)?example:undefined,[example,data]);
  const datasetVersion=useMemo(()=>data?positionVersion(data.spots):"",[data]);
  const exampleSpot=verified?.graph&&data?data.spots.findIndex(spot=>spot[0]===exampleCenter):-1;
  const guide=useGuide();
  const [focus,setFocus]=useState(false);
  const [historyHost,setHistoryHost]=useState<HTMLDivElement|null>(null);
  useEffect(()=>{
    setMode(initialMode(entry));
  },[entry]);
  useEffect(()=>{if(data&&dataset.local)guideAction("local-dataset");},[dataset.id,dataset.local,data]);
  useEffect(()=>{
    document.body.dataset.focus=focus?"workspace":"";
    const key=(event:KeyboardEvent)=>{
      if(event.defaultPrevented||document.querySelector("dialog[open]")||
        (event.target instanceof HTMLElement&&event.target.closest("input,textarea,select,[contenteditable=true]"))) return;
      if(event.key==="Escape"&&focus) setFocus(false);
      if(event.key.toLowerCase()==="f"&&!event.altKey&&!event.ctrlKey&&!event.metaKey) setFocus(value=>!value);
    };
    window.addEventListener("keydown",key);
    return ()=>{delete document.body.dataset.focus;window.removeEventListener("keydown",key);};
  },[focus]);
  const panelRight=right&&!focus,panelLeft=left&&!focus;
  const navigation = [
    ["explore", Crosshair], ["graph", Network], ["clustering", BoxSelect],
    ["compare", GitCompareArrows], ["guided", BookOpen],
  ] as const;
  const contents=(
    <main className="workbench" data-workspace-mode={mode} data-example={verified?.id}
      data-guide-ready={data&&dataset.local?"local-dataset":undefined}>
      <div className="workbar">
        <div className="work-breadcrumb">
          <Database size={15} />
          <select className="dataset-switch" data-guide="dataset" aria-label={t("Dataset","数据集")} value={dataset.id}
            onChange={e => {const next = datasets.find(d=>d.id===e.target.value);if(next)location.hash=workspaceHref(next.id)+(mode==="explore"?"":"?module="+mode);}}>
            {datasets.map(d=><option value={d.id} key={d.id}>{t(...d.name)}</option>)}
          </select>
          <i>/</i>
          <b>{labels[mode]}</b>
        </div>
        <div className="workbar-actions">{data&&<LinkControl/>}<GuideInvitation/><div ref={setHistoryHost} data-guide="history"/>
          <button type="button" className="icon-btn" aria-pressed={focus}
            aria-label={focus?t("Exit focus mode","退出专注模式"):t("Focus mode","专注模式")} title={focus?t("Exit focus mode (Esc)","退出专注模式（Esc）"):t("Focus mode (F)","专注模式（F）")}
            onClick={()=>setFocus(!focus)}>{focus?<Minimize2 size={16}/>:<Maximize2 size={16}/>}</button>
        </div>
      </div>
      {example&&data&&!verified&&<div className="analysis-offline" role="status">{t(
        "The source version no longer matches this example. The current slice is open with standard settings.",
        "当前数据版本与案例不一致。已使用标准设置打开当前切片。")}</div>}
      <div className={"workgrid " + (panelLeft ? "left-open " : "") + (panelRight ? "right-open" : "")}>
        <aside className="rail" id="workspace-navigation" data-guide="modules">
          <button className="rail-toggle" aria-expanded={left} aria-controls="workspace-navigation"
            aria-label={t("Toggle navigation", "折叠或展开导航")}
            title={t("Toggle navigation", "折叠或展开导航")} onClick={() => setLeft(!left)}>
            {left ? <PanelLeftClose size={18} /> : <PanelLeftOpen size={18} />}
          </button>
          {navigation.map(([id,Icon])=><button key={id} type="button"
            className={"rail-item "+(mode===id?"active ":"")+(id==="guided"?"rail-guide":"")}
            aria-current={mode===id?"page":undefined}
            aria-label={id==="guided"?t("Task tutorials","任务教程"):labels[id]} title={id==="guided"?t("Task tutorials","任务教程"):labels[id]}
            onClick={()=>id==="guided"?guide.center():setMode(id)}><Icon size={17}/><span>{id==="guided"?t("Task tutorials","任务教程"):labels[id]}</span></button>)}
        </aside>
        {data ? <WorkspaceContents dataset={dataset} data={data} mode={mode} setMode={setMode}
          right={panelRight} historyHost={historyHost} example={verified}
          setRight={value=>{if(focus)setFocus(false);setRight(value);}}/> :
          <div className="canvas-column"><SliceStatus dataset={dataset} loading={loading} error={error} retry={retry}/></div>}
      </div>
    </main>
  );
  return data ? <RoiProvider key={datasetVersion} dataset={dataset} data={data} mode={mode} navigate={setMode}
    example={verified?.roi?{ids:verified.roi}:undefined} exampleSpot={exampleSpot>=0?exampleSpot:undefined}>{contents}</RoiProvider>
    : contents;
}

function WorkspaceContents({dataset,data,mode,setMode,right,setRight,historyHost,example}:{
  dataset:Dataset;data:Slice;mode:WorkspaceMode;setMode:(mode:WorkspaceMode)=>void;right:boolean;
  setRight:(value:boolean)=>void;historyHost:HTMLDivElement|null;example?:AnalysisExample;
}){
  const {view,setView}=useRoi()!;
  const [multi,setMulti]=useState(example?.view==="multi");
  const [sizes,setSizes]=useState<Partial<Record<WorkspaceMode,number>>>({});
  const size=sizes[mode]??1, setSize=(value:number)=>setSizes(previous=>({...previous,[mode]:value}));
  return <>
    <ExploreContent dataset={dataset} data={data} shown={mode==="explore"} view={view} setView={setView}
      multi={multi&&dataset.modalities.length>1} setMulti={setMulti} right={right}
      setRight={setRight} size={size} setSize={setSize} initialFeatures={example?.features}/>
    <AnalysisWorkspace mode={mode} setMode={setMode} dataset={dataset} data={data} view={view} onView={setView}
      right={right} historyHost={historyHost} setRight={setRight} size={size} setSize={setSize} example={example}/>
  </>;
}

function ExploreContent({dataset,data,multi,setMulti,right,setRight,size,setSize,shown,view,setView,initialFeatures}: {
  dataset:Dataset;data:Slice;multi:boolean;setMulti:(multi:boolean)=>void;right:boolean;size:number;shown:boolean;
  initialFeatures?:Record<string,string>;setRight:(open:boolean)=>void;setSize:(value:number)=>void;view:View;setView:(view:View)=>void;
}) {
  const t=useText();
  const [mod,setMod]=useState<Modality>(dataset.modalities[0]);
  const [secondary,setSecondary]=useState<Modality>(dataset.modalities[1] ?? dataset.modalities[0]);
  const [features,setFeatures]=useState(()=>({...data.default,...initialFeatures}));
  const [opacity,setOpacity]=useState(100);
  const [pairedCameras,setPairedCameras]=useState(true);
  const [panelViews,setPanelViews]=useState<Record<string,View>>({});
  const [ranges,setRanges]=useState<Record<string,[number,number]|undefined>>({});
  const {spot:selected,setSpot:setSelected}=useRoi()!;
  const [scales,setScales]=useState<Record<Modality, DisplayScale>>(
    Object.fromEntries(dataset.modalities.map(m=>[m,dataset.description[m].scale])),
  );
  const counterpart = secondary===mod ? dataset.modalities.find(m=>m!==mod)! : secondary;
  const visible = !multi ? [mod] : dataset.modalities.length===2 ? dataset.modalities : [mod,counterpart];
  const current = features[mod], spot = selected === null ? null : data.spots[selected];
  const rangeKey=mod+"|"+current+"|"+scales[mod],range=ranges[rangeKey],raw=data.features[mod][current];
  const transform=scales[mod];
  const full=useMemo<[number,number]>(()=>[displayValue(Math.min(...raw),transform),displayValue(Math.max(...raw),transform)],[raw,transform]);
  const modalityName = useModalityName(dataset);
  useEffect(()=>{
    if(document.documentElement.dataset.studioCapture!=="hero")return;
    const pose=(event:Event)=>{
      const {detail}=event as CustomEvent<{view:typeof origin;selected?:number|null}>;
      setView(detail.view);
      if(detail.selected!==undefined) setSelected(detail.selected);
    };
    window.addEventListener("studio:camera",pose);
    return ()=>window.removeEventListener("studio:camera",pose);
  },[setSelected,setView]);
  if(!shown)return null;
  const viewOptions:readonly (readonly [string,string])[]=
    dataset.modalities.length>1?[["spatial",t("Spatial view","空间视图")],["multi",t("Multi-view","多视图")]]:
      [["spatial",t("Spatial view","空间视图")]];
  const exportExpression=()=>saveCsv(dataset.id+"-"+current,["dataset","position","x","y","modality","feature","published_x"],
    data.spots.map(([id,x,y],i)=>[dataset.id,id,x,y,mod,current,raw[i]]));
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
              className="icon-btn" data-guide="inspector-toggle"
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
          <WorkspaceToolbar module="explore" value={multi?"multi":"spatial"} change={value=>setMulti(value==="multi")} views={viewOptions}
            layout={multi?<label className="analysis-check"><input type="checkbox" checked={pairedCameras} onChange={e=>setPairedCameras(e.target.checked)}/>
              {t("Link spatial panels","同步空间画布视野")}</label>:undefined}
            downloads={<button className="text-link" onClick={exportExpression}>{t("Export expression CSV","导出表达 CSV")}</button>}
            display={<>
              <NumericParameter label={t("Point size","点大小")} sliderId="point-size"
                min={.5} max={1.8} step={.1} unit="×" value={size} onChange={setSize}/>
              <NumericParameter label={t("Point opacity","散点透明度")}
                min={20} max={100} step={5} unit="%" value={opacity} onChange={setOpacity}/>
            </>}/>
          <div className={"plots explore-plots " + (multi ? "double" : "")} data-guide="canvas">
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
                  onClear={()=>setSelected(null)}
                  size={size}
                  opacity={opacity/100}
                  range={ranges[m+"|"+features[m]+"|"+scales[m]]}
                  view={multi&&!pairedCameras?panelViews[m]??view:view}
                  onView={multi&&!pairedCameras?next=>setPanelViews(previous=>({...previous,[m]:next})):setView}
                />
                <div className="plot-footer">
                  <Legend
                    mode={scales[m]}
                    values={data.features[m][features[m]]}
                    range={ranges[m+"|"+features[m]+"|"+scales[m]]}
                  />
                  {multi&&!pairedCameras?<PlotTools view={panelViews[m]??view}
                    onView={next=>setPanelViews(previous=>({...previous,[m]:next}))}/>:
                    m===visible.at(-1)&&<PlotTools view={view} onView={setView}/>}
                </div>
              </section>
            ))}
          </div>
          <div className="canvas-status">
            <RoiTools/>
            <span>
              <MousePointer2 size={14} />
              {t("Drag to pan · Scroll to zoom", "拖动平移 · 滚轮缩放")}
            </span>
            <small>{Math.round(view.k * 100)}%</small>
          </div>
        </div>
        <div className="inspector-frame" id="workspace-inspector" inert={!right} aria-hidden={!right}>
          <aside className="inspector" data-guide="inspector">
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
              <div data-guide="expression-modality"><ModSwitch dataset={dataset} mod={mod} change={value=>{
                if(value!==mod){setMod(value);guideAction("expression-modality");}
              }}/></div>
              {multi&&dataset.modalities.length>2&&<label className="analysis-field">
                <span>{t("Compare modality","对照模态")}</span>
                <select className="select-feature" value={counterpart} onChange={e=>setSecondary(e.target.value)}>
                  {dataset.modalities.filter(m=>m!==mod).map(m=><option key={m} value={m}>{modalityName(m)}</option>)}
                </select>
              </label>}
              <label>{t(...dataset.description[mod].feature)}
                <InfoTip label={t("Feature","特征")}>{t("Choose a measured gene, protein or peak in this modality. The spatial legend shows its display transform.",
                  "选择当前模态测量的基因、蛋白或峰。空间图例标注其显示变换。")}</InfoTip></label>
              <FeaturePicker
                key={mod}
                current={current}
                names={Object.keys(data.features[mod])}
                placeholder={dataset.description[mod].feature[0]==="Feature"?undefined:t("Search genomic intervals…","搜索基因组区间…")}
                change={(f) => {setFeatures({...features,[mod]:f});guideAction("expression-feature");}}
              />
              <small>
                {Object.keys(data.features[mod]).length}{" "}
                {t("available features", "个可选特征")}{" · "}{t(...dataset.description[mod].measurement)}
              </small>
            </section>
            <section>
              <div className="kicker">{t("DISPLAY", "显示")}</div>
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
              <details className="analysis-advanced">
                <summary>{t("Display range","显示范围")}</summary>
                <label className="analysis-check"><input type="checkbox" checked={!!range} disabled={full[0]===full[1]}
                  onChange={e=>setRanges({...ranges,[rangeKey]:e.target.checked?full:undefined})}/>{t("Clip the color scale","截断显示色阶")}</label>
                {range&&([t("Color minimum","色阶下限"),t("Color maximum","色阶上限")]).map((label,i)=><label key={rangeKey+i}>
                  {label}<input className="select-feature" type="number" step="any" defaultValue={range[i]}
                    onBlur={e=>{
                      const value=e.target.valueAsNumber;
                      if(!Number.isFinite(value)||(i===0?value>=range[1]:value<=range[0])){
                        e.target.value=String(range[i]);return;
                      }
                      setRanges({...ranges,[rangeKey]:i===0?[value,range[1]]:[range[0],value]});
                    }}/></label>)}
              </details>
            </section>
            <section><RoiManager dataset={dataset} data={data} values={data.features[mod][current]}/></section>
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
