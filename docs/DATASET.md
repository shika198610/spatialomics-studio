# SpatialOmics Studio · 数据说明

目前注册 Human Lymph Node、Mouse Spleen、Mouse Thymus 三个切片，全部位点均参与浏览。三套发布矩阵、完整获取流程和衍生面板分别列于下文。

## Human Lymph Node（Phase 1）

## 来源与再分发

使用 Huang（2024）在 Zenodo 发布的 Dataset for PRAGA v2 中的 HLN 切片。归档 README 将其归至 Long 等人的 SpatialGlue 研究。研究使用人类淋巴结组织和 Visium CytAssist 测量。HLN 为归档目录名，本项目未进一步推断供体身份或样本编号。[PRAGA 发布记录](https://zenodo.org/records/14591305) · [SpatialGlue 研究](https://doi.org/10.1038/s41592-024-02316-4)

已检查两个项目的官方仓库与候选发布记录。PRAGA 的 Data.zip 含 HLN、Mouse_Brain 和 Simulation。SpatialGlue 的 Data_SpatialGlue.zip（671.9 MB）记录了 17 个数据集，其中含两个人类淋巴结数据集。Phase 1 仅从 PRAGA 读取 HLN，Phase 2A 则从 SpatialGlue 归档读取独立的小鼠切片。两个 Zenodo 记录均列出 CC BY 4.0。源代码许可与数据许可分别处理。[PRAGA 仓库](https://github.com/Xubin-s-Lab/PRAGA) · [SpatialGlue 仓库](https://github.com/JinmiaoChenLab/SpatialGlue) · [SpatialGlue 发布记录](https://zenodo.org/records/10362607)

衍生文件保留全部位点、筛选特征、调整列顺序用于屏幕显示。数据发布时应保留作者、DOI、许可链接及修改说明。静态资源附带 [ATTRIBUTION.txt](../public/data/ATTRIBUTION.txt)。[CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)

## 获取与验证

从项目根目录运行 README 的三个 Python 脚本。下载器通过 HTTP Range 读取 ZIP 中央目录与指定成员，无需提取其他组织。ZIP 成员校验 CRC，准备步骤再验证具体源文件的 SHA-256。如代理不支持 Range，可从记录页手工下载 Data.zip（发布方 MD5 为 `25cdaef517bd2760ddbd406b2fab0afc`），将以下 HLN 文件解压至 `data/raw/`，再按下文准备两套小鼠源文件后运行准备与验证脚本。

|归档内文件|字节|SHA-256|
|---|---:|---|
|HLN/adata_RNA.h5ad|56,563,170|`d9eab0cdf8cdefe6ed60943e178bf38ce43b0b09dade6e5da268be2db0308360`|
|HLN/adata_ADT.h5ad|1,139,080|`396aaf1466f522bfbe8dd14308aeb6033990252b77749e48977d3127c0c23af5`|
|HLN/GT_labels.txt|10,452|`3df1d6430fe515adff7f6d9842bd28646232ccaaf9a406548a9f97cb5f142b63`|

下载器还保存归档顶层 README.txt。Git 忽略大型原始数据。固定输入导出的 UTF-8 JSON 为 1,150,420 字节，SHA-256 为 `d5fce32359dca6545f6654e943632079b7daf2592b03fe37f86bc555ced96a51`。

## 实际检查

|字段|RNA|蛋白质|
|---|---:|---:|
|X 维度（位点 × 特征）|3,484 × 18,085|3,484 × 31|
|X 编码与类型|CSR，float32|CSR，float32|
|存储非零数|6,824,486|105,474|
|非零值范围|1–1,377|35–1,110,000|
|var/feature_types|Gene Expression|Antibody Capture|
|可探索特征|64|31|

- **位点与坐标**。读取两份 `obs/_index`，验证非空与唯一性，核对条形码集合。建立 ADT 的条形码索引后按 RNA 顺序重排。3,484 个共同位点，两侧独有位点均为 0。比对重排后的 `obsm/spatial`，坐标不一致数为 0，同一切片内无重复坐标。
- **坐标单位**。原文件提供两列整数网格坐标。画布横轴取第二列（0–127），向下的纵轴取第一列（7–76），采用相同缩放系数。无抖动、抽样或组织插值。坐标缺少物理标定，界面只标方向。
- **表达值**。核验稀疏矩阵结构、索引边界、行指针和全部存储值。全矩阵无负数、缺失或非有限数，数值均可精确表示为整数。稀疏隐式项为 0。两份文件均无 raw 表达层，layers 和 uns 为空。不能由整数性推出原始 UMI 或排除上游抗体归一化。详情中统一称为发布矩阵值 X。
- **特征标识**。读取 `var/_index` 和 `var/gene_ids`。两个抗体列同名 PTPRC，按源标识 PTPRC_1、PTPRC_2 分开展示。RNA 的 genome 为 GRCh38。
- **参考标签**。GT_labels.txt 包含 3,484 行整数，取值 0–9，缺少条形码、区域释义与可独立核验的顺序映射。保留源文件供考证，本版不将编号绑定到位点，也不计算 ARI、NMI。

## 特征选择和数据接口

RNA 先保留与抗体靶标同名的基因与 `scripts/prepare_data.py` 的明确标记基因清单的并集。在本切片中命中 44 个基因。其余按全切片表达总量降序补至 64 个，同值按源列顺序稳定排序。全部 31 个抗体列进入界面。这一固定面板服务于浏览；后续分析应从完整 H5AD 建立独立的特征筛选和预处理流程。

`public/data/hln.json` 的 `schema` 为 1。字段如下。

|字段|含义|
|---|---|
|spots[i]|[barcode, x, y]，统一为 RNA 条形码顺序|
|features[modality][feature][i]|该条形码、模态、特征的源 X 值|
|dimensions|源矩阵的特征数|
|default|每个模态的初始特征 MS4A1|
|spacing|源网格中各位点最近邻距离的中位数，用于初始绘点半径|

全切片一次载入。屏幕色阶采用 Viridis 锚点间插值，映射每个特征当前变换后的完整最小与最大值。RNA 默认使用 ln(1 + X)，蛋白质默认使用线性 X，可分别切换。变换仅用于显示，没有百分位截断。点详情和导出 JSON 保存源数值。独立验证逐点重建原始 CSR 行，核对 330,980 个导出测量值与两份文件的坐标。

## Mouse Spleen 与 Mouse Thymus（Phase 2A）

Long（2023）的 SpatialGlue v3 发布包声明 CC BY 4.0。选取 SPOTS 的 Spleen1 切片与 Stereo-CITE-seq 的 Thymus1 切片。下载器只读取所需四个归档成员，校验压缩成员 CRC，准备脚本核对已固定的 SHA-256。手动流程可从发布页下载 Data_SpatialGlue.zip（发布 MD5 为 `b766948c1136bb3af2f3e6e85dc81cfe`），将下列切片目录内的两个 H5AD 分别解压到 `data/raw/spleen/` 和 `data/raw/thymus/`。[SpatialGlue v3](https://zenodo.org/records/10362607) · [研究论文](https://doi.org/10.1038/s41592-024-02316-4) · [SPOTS 原始数据](https://www.ncbi.nlm.nih.gov/geo/query/acc.cgi?acc=GSE198353) · [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)

|字段|Mouse Spleen|Mouse Thymus|
|---|---|---|
|归档目录|Dataset1_Mouse_Spleen1|Dataset3_Mouse_Thymus1|
|配对位点及源 RNA/ADT 特征|2,568 × 32,285 RNA；2,568 × 21 ADT|4,697 × 23,622 RNA；4,697 × 51 ADT|
|RNA / ADT 存储|CSR float32 / 稠密 float32|CSR float64 / CSR float64|
|矩阵存储值范围（稀疏项另含隐式 0）|RNA 1–1,208，ADT 0–803|RNA 1–1,997，ADT 1–24,103|
|浏览面板及默认特征|64 RNA（Cd74）/ 21 ADT（CD19）|64 RNA（Cd3d）/ 51 ADT（Mouse-CD3）|
|画布坐标范围|x 3–127，y 0–66|x 8,919–17,019，y 11,070–20,470|
|导出体积（未压缩）|686,714 B|1,361,493 B|
|逐值回验|218,280|540,155|

原始 H5AD 的 SHA-256 记录在 [准备脚本](../scripts/prepare_data.py)；发布文件全量保存在忽略目录中。两套鼠源数据的矩阵均未发现缺失、非有限、负数或导出标识冲突，ADT 无重复名称。稀疏项按源矩阵语义还原为 0。所选文件缺少可靠的上游归一化记录及参考标签。展示值统一以发布矩阵的 X 表述。

### 位点对齐

- **脾脏**。两种模态的 `obs/_index` 均有 2,568 个唯一条形码，集合完全相等。按条形码重排后，`obsm/spatial` 两列逐位点一致，画布取第二列为 x、第一列为 y。
- **胸腺**。两种模态均有 4,697 个唯一的 bin ID，集合完全相等。每个 `obs/_index` 的 `i_j` 与 `obs/x,y` 可独立对应。RNA 原点为 `(8919,11070)`，ADT 原点为 `(8917,11084)`，两者都等于各自原点加 `100 × (i,j)`。每个模态的 `obsm/spatial` 与 `obs/x,y` 坐标集合一致，但只有 5/4,697 行的位置一一吻合。以明确关联 ID 的 `obs/x,y` 为准，ADT 增加固定平移 `(+2,−14)` 后与 RNA 空间坐标逐位点完全一致，前端保存 RNA 坐标系。没有缩放、插值或行号配对。
- 所有坐标都保持原始相对间距。文件没有提供可核实的物理单位。胸腺 ID 表示空间网格 bin。

### 筛选与注册

三个切片都保留 64 个 RNA 特征。鼠源 RNA 用大小写无关的靶标匹配、预定淋巴组织标记与默认特征作为种子，再按总表达量降序补足，保留发布方的特征名称和大小写。蛋白质特征全部保留。固定输入复跑生成完全相同的 JSON，HLN 文件也与 v0.1 字节一致。

前端在 `src/datasets.ts` 注册双语名称、技术、来源、许可、预处理与标签状态等，`src/dataset-facts.json` 是准备脚本生成的位点数、维度、覆盖范围和空间边界。浏览 JSON 保持 schema 1；工作台通过 `#/workspace/<id>` 按需读取并验证元数据一致性。供后续科学计算使用的完整特征维度来自 H5AD。

## Phase 2B 完整矩阵分析

后端读取发布方的完整 H5AD `X`，验证摘要、维度、稀疏结构、有限值、位点标识与跨模态坐标后，借助现有浏览文件复核同序 ID 与坐标。三套切片保留全部配对位点。源 `raw`、`layers`、`obs`、`var`、`uns` 审计记录在准备接口和阶段基准数据中。

人类淋巴结 RNA 和两套鼠源数据采用对应发布方的运行入口或教程作为预处理依据。HLN ADT 的源文件缺少上游校正的完整记录，本阶段沿用其发布值并按特征标准化。HLN 标签缺少可验证的 ID 映射，所选鼠源 H5AD 的 obs 未提供可靠参考标注。[方法与引用](ALGORITHMS.md) · [数据审计与基准 JSON](experiments/phase2b-benchmarks.json) · [Phase 2B 验收](PHASE2B_REPORT.md)

