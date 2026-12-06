# Human Lymph Node · 数据说明

## 来源与再分发

使用 Huang（2024）在 Zenodo 发布的 Dataset for PRAGA v2 中的 HLN 切片。归档 README 将其归至 Long 等人的 SpatialGlue 研究。研究使用人类淋巴结组织和 Visium CytAssist 测量。HLN 为归档目录名，本项目未进一步推断供体身份或样本编号。[PRAGA 发布记录](https://zenodo.org/records/14591305) · [SpatialGlue 研究](https://doi.org/10.1038/s41592-024-02316-4)

已检查两个项目的官方仓库与候选发布记录。PRAGA 的 Data.zip 含 HLN、Mouse_Brain 和 Simulation。SpatialGlue 的 Data_SpatialGlue.zip（671.9 MB）记录了 17 个数据集，其中含两个人类淋巴结数据集。本次只读取 PRAGA 的 HLN 文件，未下载 SpatialGlue 的完整归档或将两个版本拼接。两个 Zenodo 记录均列出 CC BY 4.0。源代码许可与数据许可分别处理。[PRAGA 仓库](https://github.com/Xubin-s-Lab/PRAGA) · [SpatialGlue 仓库](https://github.com/JinmiaoChenLab/SpatialGlue) · [SpatialGlue 发布记录](https://zenodo.org/records/10362607)

衍生文件保留全部位点、筛选特征、调整列顺序用于屏幕显示。数据发布时应保留作者、DOI、许可链接及修改说明。静态资源附带 [ATTRIBUTION.txt](../public/data/ATTRIBUTION.txt)。[CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)

## 获取与验证

从项目根目录运行 README 的三个 Python 脚本。下载器通过 HTTP Range 读取 ZIP 中央目录与指定成员，无需提取其他组织。ZIP 成员校验 CRC，准备步骤再验证具体源文件的 SHA-256。如代理不支持 Range，可从记录页手工下载 Data.zip（发布方 MD5 为 `25cdaef517bd2760ddbd406b2fab0afc`），将以下 HLN 文件解压至 `data/raw/` 后直接运行准备与验证脚本。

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

