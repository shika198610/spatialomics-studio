import {
  ArrowRight,
  ArrowUpRight,
  BookOpen,
  Crosshair,
  Database,
  Route,
  ScanLine,
} from "lucide-react";
import type { Slice } from "./data";
import { useText } from "./i18n";
import {
  CatalogRow,
  Foot,
  Preview,
  Stats,
  WorkspaceLink,
  license,
  paper,
  source,
} from "./Shared";

export function Home({ data }: { data: Slice }) {
  const t = useText();
  return (
    <>
      <main className="container home">
        <section className="hero">
          <div className="hero-copy">
            <div className="release">
              <span /> {t("RESEARCH SOFTWARE", "科研软件")} <i /> v0.1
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
          <Preview data={data} />
        </section>
        <Stats data={data} />
        <section className="home-section">
          <div className="section-title">
            <div>
              <div className="kicker">
                <Database size={14} />
                {t("DATA COLLECTION", "数据集合")}
              </div>
              <h2>{t("Inside the dataset", "走进数据集")}</h2>
            </div>
            <a className="text-link" href="#/datasets">
              {t("View dataset", "查看数据集")} <ArrowRight size={16} />
            </a>
          </div>
          <CatalogRow data={data} />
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
export function Datasets({ data }: { data: Slice }) {
  const t = useText();
  const rows = [
    [
      t("Organism / tissue", "物种 / 组织"),
      t("Human / lymph node", "人 / 淋巴结"),
    ],
    [t("Assay", "检测技术"), "10x Visium CytAssist"],
    [
      t("Source matrix", "源矩阵"),
      data.spots.length.toLocaleString("en-US") +
        " " +
        t("spots", "个位点") +
        " × " +
        data.dimensions.RNA.toLocaleString("en-US") +
        " RNA",
    ],
    [
      t("Explorer coverage", "可探索范围"),
      Object.keys(data.features.RNA).length +
        " RNA + " +
        data.dimensions.Protein +
        " " +
        t(
          "protein features, all paired spots",
          "个蛋白质特征，涵盖全部配对位点",
        ),
    ],
    [
      t("Data source", "数据来源"),
      <a href={source}>
        Huang · PRAGA / Zenodo <ArrowUpRight size={13} />
      </a>,
    ],
    [
      t("Original study", "原始研究"),
      <a href={paper}>
        Long et al. · Nature Methods (2024) <ArrowUpRight size={13} />
      </a>,
    ],
    [
      t("Data license", "数据许可"),
      <a href={license}>
        CC BY 4.0 <ArrowUpRight size={13} />
      </a>,
    ],
  ];
  return (
    <>
      <main className="container inner-page">
        <div className="kicker">
          <Database size={15} />
          {t("DATASETS", "数据集")}
        </div>
        <h1>Human Lymph Node</h1>
        <p className="lede">
          {t(
            "Paired transcript and antibody measurements from a human lymph node tissue section.",
            "来自同一人类淋巴结组织切片的转录本与抗体配对测量。",
          )}
        </p>
        <div className="dataset-layout">
          <Preview data={data} />
          <div className="dataset-details">
            <h2>{t("Slice details", "切片详情")}</h2>
            <dl>
              {rows.map(([k, v]) => (
                <div key={String(k)}>
                  <dt>{k}</dt>
                  <dd>{v}</dd>
                </div>
              ))}
            </dl>
            <a className="btn primary" href="#/workspace">
              {t("Open in workspace", "在工作台中打开")}{" "}
              <ArrowRight size={15} />
            </a>
          </div>
        </div>
        <Stats data={data} />
        <div className="note">
          <ScanLine size={18} />
          <p>
            {t(
              "All spots are matched by barcode and checked for coordinate agreement. The explorer displays a 64-gene panel and all antibody features.",
              "所有位点均按条形码匹配，并逐点核实坐标。工作台展示 64 个基因及全部抗体特征。",
            )}
          </p>
        </div>
      </main>
      <Foot />
    </>
  );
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
        "We verify unique barcodes, join protein rows to RNA barcodes, and compare both spatial coordinates exactly. The canvas maps the second spatial column to x and the first to downward y with equal scale. Source grid coordinates have no verified physical unit.",
        "检查条形码唯一性，将蛋白质行按 RNA 条形码重排，再精确比对两列坐标。画布以第二列为横轴、第一列为向下的纵轴，两个轴等比缩放。源网格坐标的物理单位未经核实。",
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
        "A spatial neighbor graph connects nearby spots in coordinate space. A feature graph connects spots with similar molecular profiles. Future analyses will compare these neighborhoods and study how modality weights affect a joint representation.",
        "空间邻接图连接坐标邻近的位点。特征相似度图连接分子表达谱相近的位点。后续将比较两类邻域，并研究模态权重对联合表示的影响。",
      ),
    ],
    [
      t("Guided analysis", "引导式分析"),
      t(
        "Version 0.1 supports data selection and interactive expression exploration. The planned workflow proceeds through preprocessing, graph construction, clustering, multimodal fusion, then comparison and export. These computation steps await later phases.",
        "v0.1 支持数据选择和交互式表达探索。计划中的后续步骤依次为预处理、图构建、聚类、多模态融合、比较与导出。计算环节将在后续阶段开发。",
      ),
    ],
    [
      t("References", "参考文献"),
      t(
        "SpatialGlue provides the original study context for this slice. The PRAGA release supplies the paired H5AD matrices used here. The accompanying label file has no barcode column, so this version does not assign reference labels to spots.",
        "SpatialGlue 提供切片的原始研究背景，本平台读取 PRAGA 发布的配对 H5AD 矩阵。配套标签文件缺少条形码，本版本未给位点分配参考标签。",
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
                    <a href={source}>Huang (2024), Dataset for PRAGA ↗</a>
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
