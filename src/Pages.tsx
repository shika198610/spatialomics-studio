import {
  ArrowRight,
  ArrowUpRight,
  BookOpen,
  Crosshair,
  Database,
  Route,
} from "lucide-react";
import { useEffect,useRef,useState } from "react";
import { useSlice } from "./data";
import { datasets, type Dataset, type DatasetId, workspaceHref, paper, useModalityName } from "./datasets";
import { ProductDemo } from "./Demo";
import { useText } from "./i18n";
import {
  CatalogRow,
  Foot,
  Preview,
  Stats,
  WorkspaceLink,
  SliceStatus,
} from "./Shared";

export function Home() {
  const t = useText();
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
              <span /> {t("RESEARCH SOFTWARE", "科研软件")} <i /> v0.3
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
                "An interactive workspace for exploring paired RNA and protein expression in tissue.",
                "在交互式科研工作台中，探索组织切片上配对的 RNA 与蛋白质表达。",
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
          {datasets.map(dataset=><CatalogRow key={dataset.id} dataset={dataset}/>)}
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
  const t=useText(), name=useModalityName(dataset);
  const counts=(numbers:Record<string,number>)=>dataset.modalities.map(m=>numbers[m].toLocaleString("en-US")+" "+name(m)).join(" + ");
  const host=useRef<HTMLElement>(null);
  const [near,setNear]=useState(false);
  useEffect(()=>{
    const observer=new IntersectionObserver(([entry])=>{
      if(entry.isIntersecting){setNear(true);observer.disconnect();}
    },{rootMargin:"180px"});
    observer.observe(host.current!);
    return ()=>observer.disconnect();
  },[]);
  const {data,error,retry}=useSlice(dataset,near);
  return <article className="dataset-card" ref={host} id={"dataset-"+dataset.id}>
    <div className="catalog-preview">
      {data ? <Preview data={data} dataset={dataset}/> : <SliceStatus error={error} retry={retry}/>}
    </div>
    <h2>{t(...dataset.name)}</h2>
    <p className="dataset-subtitle">{t(...dataset.tissue)} · {dataset.assay}</p>
    <dl className="dataset-facts">
      <div><dt>{t("Paired positions","配对位点")}</dt><dd>{dataset.count.toLocaleString("en-US")}</dd></div>
      <div><dt>{t("Published features","发布特征")}</dt><dd>{counts(dataset.dimensions)}</dd></div>
      <div><dt>{t("Browsable features","可浏览特征")}</dt><dd>{counts(dataset.coverage)}</dd></div>
    </dl>
    <a className="btn primary" href={workspaceHref(dataset.id)}>{t("Open in workspace","在工作台中打开")} <ArrowRight size={15}/></a>
    <div className="dataset-references">
      <a href={dataset.source}>{dataset.credit} <ArrowUpRight size={12}/></a>
      <a href={dataset.paper}>Long et al. (2024) <ArrowUpRight size={12}/></a>
      <a href={dataset.license}>CC BY 4.0 <ArrowUpRight size={12}/></a>
    </div>
  </article>;
}

export function Datasets({highlight}:{highlight?:DatasetId}) {
  const t=useText();
  useEffect(()=>{
    if(highlight) document.getElementById("dataset-"+highlight)?.scrollIntoView({block:"nearest"});
  },[highlight]);
  return <><main className="container inner-page">
    <div className="kicker"><Database size={15}/>{t("DATASETS","数据集")}</div>
    <h1>{t("Tissue collections","组织数据集")}</h1>
    <p className="lede">{t("Explore paired RNA and antibody measurements across tissue sections.","探索不同组织切片上的 RNA 与抗体配对测量。")}</p>
    <section className="dataset-catalog">{datasets.map(dataset=><DatasetCard key={dataset.id} dataset={dataset}/>)}</section>
  </main><Foot/></>;
}

export function Methods() {
  const t = useText();
  const sections = [
    [
      t("Spatial measurements", "空间测量"),
      t(
        "A spatial spot is a measured location on a tissue section. Its barcode identifies a row of the expression matrix. RNA and antibody features occupy separate matrices, allowing both measurements to be inspected at the same location. A spot may contain several cells.",
        "空间位点是组织切片上的测量位置，条形码标识表达矩阵的一行。RNA 与抗体特征分属两个矩阵，因此可以在同一位置查看两种测量。一个位点可能涵盖多个细胞。",
      ),
    ],
    [
      t("Pairing & coordinates", "配对与坐标"),
      t(
        "Unique location IDs link RNA and protein. Lymph node and spleen grids agree exactly. For thymus, ID-linked coordinates agree after a constant origin translation. The canvas uses the same scale on both axes. Source coordinates have no verified physical unit.",
        "按唯一位点 ID 配对 RNA 和蛋白质。淋巴结与脾脏两模态坐标完全一致；胸腺采用与 ID 对应的坐标，两模态对齐坐标原点后完全一致。画布两轴等比，源坐标的物理单位未经核实。",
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
        "Spatial KNN connects nearby positions. Feature KNN uses balanced PCA scores. Fixed-weight fusion scales each block by the square root of its weight, after equalizing the blocks' average squared norm. Cluster colors indicate local labels. Compare reports agreement between predictions.",
        "空间 KNN 连接坐标邻近的位点。特征 KNN 使用尺度平衡后的 PCA 分数。固定权重融合先平衡两块的平均平方范数，再乘以各自权重的平方根。聚类颜色仅表示各结果的本地标签，比较模块展示预测结果之间的一致性。",
      ),
    ],
    [
      t("Guided analysis", "引导式分析"),
      t(
        "Version 0.3 connects three paired slices to full-matrix preprocessing, PCA, KNN graphs, K-means, spectral clustering, fixed-weight fusion, UMAP, and comparison. Open Guided analysis in the workspace to follow these steps.",
        "v0.3 使用三套配对切片的完整矩阵，支持预处理、PCA、KNN 图、K-means、谱聚类、固定权重融合、UMAP 和结果比较。可在工作台的引导式分析中按步骤操作。",
      ),
    ],
    [
      t("References", "参考文献"),
      t(
        "PRAGA provides the lymph node slice. SpatialGlue provides the mouse spleen and thymus slices. Verified reference labels are unavailable in the selected files.",
        "淋巴结切片来自 PRAGA 发布包，脾脏与胸腺切片来自 SpatialGlue 发布包。所用文件未提供可核验的参考标签映射。",
      ),
    ],
  ];
  return (
    <>
      <main className="container inner-page">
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
          <aside>
            {sections.map(([title], i) => (
              <button
                key={i}
                onClick={() =>
                  document
                    .getElementById("method-" + i)
                    ?.scrollIntoView({ behavior: "instant", block: "start" })
                }
              >
                {title}
              </button>
            ))}
          </aside>
          <article>
            {sections.map(([title, body], i) => (
              <section id={"method-" + i} key={i}>
                <h2>{title}</h2>
                <p>{body}</p>
                {i === 4 && (
                  <a className="text-link" href="#/datasets">
                    {t("Select a dataset", "选择数据集")}{" "}
                    <ArrowRight size={15} />
                  </a>
                )}
                {i === 5 && (
                  <div className="references">
                    <a href={paper}>Long et al. (2024), Nature Methods ↗</a>
                    <a href={datasets[0].source}>Huang (2024), Dataset for PRAGA ↗</a>
                    <a href={datasets[1].source}>Long (2023), Dataset for SpatialGlue ↗</a>
                    <a href="https://github.com/Xubin-s-Lab/PRAGA">
                      PRAGA · GitHub ↗
                    </a>
                  </div>
                )}
              </section>
            ))}
          </article>
        </div>
      </main>
      <Foot />
    </>
  );
}
