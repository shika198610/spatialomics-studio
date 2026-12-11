import {
  ArrowRight,
  ArrowUpRight,
  BookOpen,
  Crosshair,
  Database,
  FileUp,
  Route,
} from "lucide-react";
import { useEffect,useRef,useState } from "react";
import { datasets, type Dataset, type DatasetId, workspaceHref, paper, releaseVersion, useDatasets, useModalityName, useRefreshCatalog } from "./datasets";
import { DatasetImport, retireDataset, useImportError } from "./DatasetImport";
import { publicDemo } from "./deployment";
import {MethodsDemos} from "./MethodsDemos";
import { ProductDemo } from "./Demo";
import {guideAction} from "./Guide";
import {LearnNav} from "./Learn";
import {EmptyAnalysis} from "./WorkspaceToolbar";
import { useText } from "./i18n";
import {
  CatalogRow,
  Foot,
  Stats,
  WorkspaceLink,
} from "./Shared";

export function Home() {
  const t = useText();
  const collection=useDatasets();
  const home = useRef<HTMLElement>(null);
  useEffect(() => {
    const observer = new IntersectionObserver(entries=>{
      for(const entry of entries) if(entry.isIntersecting){
        entry.target.classList.add("in-view");
        observer.unobserve(entry.target);
      }
    },{threshold:.1});
    home.current?.querySelectorAll(".home-section").forEach(node=>observer.observe(node));
    return ()=>observer.disconnect();
  },[]);
  return (
    <>
      <main className="container home" ref={home}>
        <section className="hero">
          <div className="hero-copy">
            <div className="release">
              <span /> {t("RESEARCH SOFTWARE", "科研软件")} <i /> {releaseVersion}
            </div>
            <h1>
              {t("Explore biology", "在空间环境中")}
              <br />
              {t("in its ", "探索")}
              <em>{t("spatial", "生物学")}</em>
              <br className="english-break" />
              <em>{t("context.", "。")}</em>
            </h1>
            <p>
              {t(
                "An interactive workspace for exploring and comparing paired molecular measurements in tissue.",
                "在交互式科研工作台中，探索和比较组织切片上的配对分子测量。",
              )}
            </p>
            <div className="actions">
              <WorkspaceLink />
              <a className="btn secondary" href="#/datasets">
                {t("Explore datasets", "浏览数据集")} <ArrowUpRight size={16} />
              </a>
            </div>
          </div>
          <ProductDemo />
        </section>
        <Stats />
        <div className="brand-strands" aria-hidden="true">
          <svg viewBox="0 0 1200 68" preserveAspectRatio="none">
            {Array.from({length:9},(_,i)=><path key={i} style={{animationDelay:`${i*90}ms`}}
              d={`M0 ${48-i*3} C240 ${48+i*2} 410 ${6+i*4} 600 ${30-i*1.7} S930 ${49+i*1.3} 1200 ${18+i*4}`}/>)}
          </svg>
        </div>
        <section className="home-section">
          <div className="section-title">
            <div>
              <div className="kicker">
                <Database size={14} />
                {t("DATA COLLECTION", "数据集合")}
              </div>
              <h2>{t("Explore the collection", "浏览数据集合")}</h2>
            </div>
            <a className="text-link" href="#/datasets">
              {t("View datasets", "查看数据集")} <ArrowRight size={16} />
            </a>
          </div>
          {collection.map(dataset=><CatalogRow key={dataset.id} dataset={dataset}/>)}
        </section>
        <section className="home-section workflow">
          <div className="kicker">
            <Route size={14} />
            {t("WORKFLOW", "工作流程")}
          </div>
          <h2>{t("From tissue to expression", "从组织到表达")}</h2>
          <div className="workflow-grid">
            {[
              [
                Database,
                t("Choose a slice", "选择切片"),
                t(
                  "Review its source, dimensions, and paired measurements.",
                  "核对数据来源、维度与配对测量。",
                ),
                "datasets",
              ],
              [
                Crosshair,
                t("Explore a feature", "探索特征"),
                t(
                  "Inspect expression at each measured tissue position.",
                  "查看各个组织测序位点上的表达值。",
                ),
                "workspace",
              ],
              [
                BookOpen,
                t("Understand the methods", "了解方法"),
                t(
                  "Read how coordinates, values, and colors are interpreted.",
                  "了解坐标、数值和配色的含义。",
                ),
                "methods",
              ],
            ].map(([Icon, title, body, url]) => {
              const I = Icon as typeof Database;
              return (
                <a key={String(url)} href={"#/" + url}>
                  <I size={19} />
                  <h3>
                    {String(title)} <ArrowUpRight size={15} />
                  </h3>
                  <p>{String(body)}</p>
                </a>
              );
            })}
          </div>
        </section>
      </main>
      <Foot />
    </>
  );
}
function DatasetCard({dataset}:{dataset:Dataset}) {
  const t=useText(), name=useModalityName(dataset), refresh=useRefreshCatalog(), describe=useImportError();
  const [retiring,setRetiring]=useState(false), [error,setError]=useState<string>();
  const counts=(numbers:Record<string,number>)=>dataset.modalities.map(m=>numbers[m].toLocaleString("en-US")+" "+name(m)).join(" + ");
  const preview=dataset.preview;
  const previewUrl=preview&&(dataset.local?preview.file:import.meta.env.BASE_URL+preview.file);
  const fmt=(value:number)=>value.toLocaleString("en-US",{maximumSignificantDigits:4});
  async function retire() {
    if (!window.confirm(t("Archive this local dataset? It will be removed from the Studio catalog.","归档此本地数据集？数据集将从平台目录中移除。"))) return;
    setRetiring(true);setError(undefined);
    try {await retireDataset(dataset);await refresh();}
    catch (failure) {setError(describe(failure));}
    finally {setRetiring(false);}
  }
  return <article className="dataset-card" id={"dataset-"+dataset.id}>
    <a className="dataset-card-main" href={workspaceHref(dataset.id)} aria-label={t("Open in workspace","在工作台中打开")}
      aria-describedby={"heading-"+dataset.id}>
      <figure className="catalog-preview">
        {preview&&previewUrl ? <img src={previewUrl} width="640" height="360" loading="lazy" decoding="async"
          alt={t("Measured tissue positions colored by","按以下特征着色的实测组织位点")+" "+name(preview.modality)+" · "+preview.feature}/>
          :<span className="preview-unavailable">{t("No static preview available","暂无静态预览")}</span>}
        <span className="catalog-preview-action" aria-hidden="true">{t("Click to explore","点击探索")} <ArrowUpRight size={13}/></span>
      </figure>
      <div className="dataset-card-body">
        {preview&&<p className="preview-note">{name(preview.modality)} · <span className="scientific-id">{preview.feature}</span> · {
          preview.scale==="log"?"ln(1 + X)":"X"} · {fmt(preview.min)}–{fmt(preview.max)}</p>}
        <h2 id={"heading-"+dataset.id}>{t(...dataset.name)}</h2>
        <p className="dataset-subtitle">{t(...dataset.species)} · {t(...dataset.tissue).split(" · ").at(-1)} · {dataset.assay}</p>
        <div className="dataset-tags">
          {dataset.modalities.map(modality=><span key={modality}>{name(modality)}</span>)}
        </div>
        <div className="dataset-card-action"><span>{dataset.count.toLocaleString("en-US")} {t("positions","位点")}</span>
          <span>{t("Open in workspace","在工作台中打开")} <ArrowRight size={15}/></span></div>
      </div>
    </a>
    <div className="dataset-card-footer">
      <details>
        <summary>{t("Dataset details","数据集详情")}</summary>
        <dl className="dataset-facts">
          <div><dt>{t("Source features","源矩阵特征")}</dt><dd>{counts(dataset.dimensions)}</dd></div>
          <div><dt>{t("Browsable features","可浏览特征")}</dt><dd>{counts(dataset.coverage)}</dd></div>
          {dataset.local&&<div><dt>{t("Import status","导入状态")}</dt><dd>{t("Registered locally","已在本地注册")}</dd></div>}
        </dl>
      </details>
      <div className="dataset-references">
        {dataset.source&&<a href={dataset.source}>{dataset.credit} <ArrowUpRight size={12}/></a>}
        {dataset.paper&&<a href={dataset.paper}>{dataset.citation??"Long et al. (2024)"} <ArrowUpRight size={12}/></a>}
        {dataset.license&&<a href={dataset.license}>CC BY 4.0 <ArrowUpRight size={12}/></a>}
        {dataset.local&&<><span>{t("User-supplied H5AD","用户提供的 H5AD")}</span>
          <button type="button" className="text-link" onClick={retire} disabled={retiring}>{t("Archive local dataset","归档本地数据集")}</button></>}
      </div>
      {error&&<p className="import-error" role="alert">{error}</p>}
    </div>
  </article>;
}

export function Datasets({highlight}:{highlight?:DatasetId}) {
  const t=useText();
  const datasets=useDatasets();
  const [importing,setImporting]=useState(false);
  const [query,setQuery]=useState(""), [modality,setModality]=useState("");
  const modalityOptions=new Map(datasets.flatMap(entry=>Object.values(entry.modalityKinds).map(item=>
    [item.id,item.id==="histone"?t("Histone","组蛋白修饰"):t(...item.name)] as const)));
  const term=query.trim().toLowerCase();
  const visible=datasets.filter(dataset=>
    (!modality||Object.values(dataset.modalityKinds).some(kind=>kind.id===modality))&&
    [dataset.name,dataset.species,dataset.tissue,dataset.assay,dataset.modalities,
      ...Object.values(dataset.description).map(item=>item.name)].flat().join(" ").toLowerCase().includes(term));
  useEffect(()=>{
    if(highlight) document.getElementById("dataset-"+highlight)?.scrollIntoView({block:"nearest"});
  },[highlight]);
  return <><main className="container inner-page">
    <div className="kicker"><Database size={15}/>{t("DATASETS","数据集")}</div>
    <div className="catalog-heading"><h1>{t("Tissue collections","组织数据集")}</h1>
      {!publicDemo&&<button className="btn primary" data-guide="import" onClick={()=>{setImporting(true);guideAction("import-opened");}}>
        <FileUp size={16}/> {t("Import dataset","导入数据集")}</button>}</div>
    <p className="lede">{t("Explore spatial molecular measurements across tissue sections.","探索不同组织切片的空间分子测量。")}</p>
    {publicDemo&&<p>{t("Public demo · Built-in datasets are read-only. H5AD import is available in the full local edition.",
      "公开演示 · 内置数据集为只读。H5AD 导入可在本地完整版使用。")}</p>}
    <div className="dataset-filters">
      <label><span>{t("Search datasets","搜索数据集")}</span><input type="search" value={query} className="select-feature"
        onChange={event=>setQuery(event.target.value)} placeholder={t("Name, tissue, species, assay, or modality","名称、组织、物种、技术或组学")}/></label>
      <div className="catalog-modalities" role="group" aria-label={t("Filter by modality","按组学筛选")}>
        {[["",t("All","全部")],...modalityOptions].map(([id,label])=><button className="btn secondary" key={id}
          aria-pressed={modality===id} onClick={()=>setModality(id)}>{label}</button>)}
      </div>
    </div>
    {visible.length?([false,true] as const).map(local=>{
      const entries=visible.filter(dataset=>Boolean(dataset.local)===local);
      const label=local?t("Local imports","本地导入"):t("Built-in datasets","内置数据集");
      return entries.length>0&&<section className="catalog-group" aria-label={label} key={String(local)}><h2>{label}</h2>
        <div className="dataset-catalog">{entries.map(dataset=><DatasetCard key={dataset.id} dataset={dataset}/>)}</div></section>;
    }):<EmptyAnalysis title={t("No datasets match these filters.","没有符合条件的数据集。")}>
      <button className="btn secondary" onClick={()=>{setQuery("");setModality("");}}>{t("Reset filters","重置筛选")}</button>
    </EmptyAnalysis>}
    {importing&&<DatasetImport onClose={()=>setImporting(false)}/>}
  </main><Foot/></>;
}

export function Methods({demo}:{demo?:string|null}) {
  const t = useText();
  useEffect(()=>{
    if(demo)document.getElementById(demo)?.scrollIntoView({block:"start"});
  },[demo]);
  const sections = [
    [
      t("Spatial measurements", "空间测量"),
      t(
        "A spatial spot is a measured location on a tissue section. Its barcode identifies a row within each paired assay. Features can be genes, antibodies, chromatin accessibility peaks, or histone modification peaks. A spot may contain several cells.",
        "空间位点是组织切片上的测量位置，条形码标识每种配对测量矩阵中的一行。特征可以是基因、抗体、染色质可及性峰或组蛋白修饰峰。一个位点可能涵盖多个细胞。",
      ),
    ],
    [
      t("Pairing & coordinates", "配对与坐标"),
      t(
        "Unique location IDs link assays and spatial coordinates. The brain files provide a separate barcode-indexed coordinate table. The thymus uses a verified constant origin shift. The canvas preserves aspect ratio and displays coordinates in source units.",
        "按唯一位点 ID 连接各组学与坐标。脑切片使用独立的条形码坐标表。胸腺使用经核实的固定原点偏移。画布保持纵横比，坐标以源文件单位显示。",
      ),
    ],
    [
      t("Reading expression", "解读表达"),
      t(
        "Spot details show X from the published matrix. RNA defaults to ln(1 + X) and protein to X. The inspector can change either transform. Viridis spans the full minimum and maximum of each displayed feature. Shared pan and zoom preserve spatial correspondence. Compare patterns across panels while reading each legend separately.",
        "位点详情给出发布矩阵中的 X 值。RNA 默认显示 ln(1 + X)，蛋白质默认显示 X。检查器可更改各模态的显示变换。Viridis 色阶覆盖当前特征显示值的完整范围。联动缩放和平移保持空间对应关系。跨视图比较时应分别读取各自图例。",
      ),
    ],
    [
      t("Graphs & integration", "图与多模态整合"),
      t(
        "Spatial KNN connects nearby positions. Feature KNN uses the balanced representation produced for each assay. Fixed-weight fusion scales each block by the square root of its weight after equalizing average squared norms. Compare reports agreement between predictions.",
        "空间 KNN 连接坐标邻近的位点。特征 KNN 使用各组学降维后经尺度平衡的表示。固定权重融合平衡每个模态的平均平方范数，再乘以各自权重的平方根。比较模块展示预测结果之间的一致性。",
      ),
    ],
    [
      t("Guided analysis", "引导式分析"),
      t(
        "Guided analysis connects full-matrix preprocessing and modality-specific reduction to KNN, clustering, fixed-weight fusion, UMAP, and comparison.",
        "引导式分析从完整矩阵的预处理和组学专属降维开始，依次进入 KNN、聚类、固定权重融合、UMAP 和结果比较。",
      ),
    ],
    [
      t("References", "参考文献"),
      t(
        "The collection uses releases from PRAGA, SpatialGlue, and mTopic. The brain slices come from Zhang et al. (2023). Verified spot-level reference labels are unavailable in the selected files.",
        "数据集来自 PRAGA、SpatialGlue 和 mTopic 发布包。脑组织切片来自 Zhang 等人（2023）的研究。所用文件未提供可核验的逐位点参考标签。",
      ),
    ],
  ];
  return (
    <>
      <main className="container inner-page methods-page">
        <LearnNav section="methods"/>
        <div className="kicker">
          <BookOpen size={15} />
          {t("METHODS", "方法")}
        </div>
        <h1>{t("Methods & workflow", "方法与流程")}</h1>
        <p className="lede">
          {t(
            "How the studio connects measurements, tissue coordinates, and spatial views.",
            "了解平台如何关联表达测量、组织坐标与空间视图。",
          )}
        </p>
        <div className="method-layout">
          <aside aria-label={t("On this page","本页目录")}>
            {[
              ["overview",t("Platform overview","平台概览")],["method-principles",t("Scientific methods","科学方法")],
              ["method-demos",t("Interactive demonstrations","交互式演示")],
              ["method-workflows",t("Practical workflows","任务教程")],["method-limits",t("Interpretation & limitations","解读与局限")],
            ].map(([id,label])=><button type="button" key={id}
              onClick={()=>document.getElementById(id)?.scrollIntoView({block:"start"})}>{label}</button>)}
          </aside>
          <article className="methods-article">
            <section id="overview"><h2>{t("Platform overview","平台概览")}</h2><p>{sections[0][1]}</p><p>{sections[1][1]}</p></section>
            <section id="method-principles">
              <h2>{t("Scientific methods","科学方法")}</h2>
              <div className="method-principles">{sections.slice(2,4).map(([title,body])=><div key={title}><h3>{title}</h3><p>{body}</p></div>)}</div>
            </section>
            <section id="method-demos">
              <h2>{t("Interactive demonstrations","交互式演示")}</h2>
              <p>{t("The examples use small teaching datasets. Each entry opens a corresponding task with real data in the Workspace.",
                "演示使用小型教学数据。每个实际操作入口都会打开工作台中相应的真实数据任务。")}</p>
              <MethodsDemos/>
            </section>
            <section id="method-workflows">
              <h2>{t("Practical workflows","任务教程")}</h2>
              <p>{t("Pick a task and work through it in the live application.","选择一项任务，在实际应用里逐步完成。")}</p>
              <a className="btn secondary" href="#/learn/tutorials">{t("Open Guided Workflows","查看任务教程")} <ArrowRight size={14}/></a>
            </section>
            <section id="method-limits">
              <h2>{t("Interpretation & limitations","解读与局限")}</h2>
              <p>{sections[5][1]}</p>
              <p>{t("Cluster labels, feature rankings and matched colors summarize patterns in the selected slice. Independent biological validation requires appropriate samples and reference data.",
                "簇标签、特征排名及匹配色总结当前切片中的模式。独立生物验证需要合适的样本与参考数据。")}</p>
              <div className="references">
                <a href={paper}>Long et al. (2024), Nature Methods ↗</a>
                <a href={datasets[0].source}>Huang (2024), Dataset for PRAGA ↗</a>
                <a href={datasets[1].source}>Long (2023), Dataset for SpatialGlue ↗</a>
                <a href="https://doi.org/10.5281/zenodo.15471869">Rutkowski et al. (2025), mTopic data ↗</a>
                <a href="https://doi.org/10.1038/s41586-023-05795-1">Zhang et al. (2023), Nature ↗</a>
              </div>
            </section>
          </article>
        </div>
      </main>
      <Foot />
    </>
  );
}
