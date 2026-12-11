# SpatialOmics Studio v0.5.1 · Phase 3A 论文素材

本材料面向《空间多组学数据分析与可视化平台的设计与实现》。系统设计依据实际代码，科学比较依据完整发布矩阵，任务教程证据来自开发者操作 Chrome 的端到端脚本。负责人最终人工视觉验收和独立参与者测试均待完成。

## 1. 可复现基线

实验使用 **v0.5.1**，Git 基提交为 `7bbf388`。352 个文件的冻结源码快照保存在课程材料中，ZIP SHA-256 为 `89206beb0e590d7e6c692b1718378c5ff5a3c6517a9edae777d41cfdbceca244`。下面的清单标识各个实验文件的散列。[源码快照校验清单](experiments/phase3a/source-snapshot.json)

实验使用 [预声明参数](experiments/phase3a-protocol.json) 与 [运行清单](experiments/phase3a/manifest.json)。清单包括源码散列、Python 实际依赖版本、源矩阵及浏览资产 SHA-256、统一位点顺序的散列。原始数据位于本地忽略目录，按发布方、版本和注册摘要重新获取。[数据获取说明](DATASET.md)

实验按实际归档的协议比较算法、融合权重、随机种子、簇数、谱图 K、空间一致性和全组织 Jaccard。[项目计划](PROJECT_PLAN.md) · [实验配置](experiments/phase3a-protocol.json)

## 2. 实际架构与交互

React 和 TypeScript 管理数据集、共享选点、ROI 与视图状态。Explore、Graph Lab、Clustering、Compare 共用工作台工具栏，显示设置、图像与数据导出、历史与帮助沿用一致入口。空间视图共享切片视野与位点 ID，UMAP 保留独立坐标系。统一选点和 ROI 通过位点 ID 对应。切片切换需重新验证状态。FastAPI 负责摘要校验、位点对齐、预处理和科学计算。同源接口返回计算参数、位点与任务状态。历史结果采用浏览器 IndexedDB，ROI 及教程进度由浏览器本地持久化，恢复操作检查数据和位点版本。[架构图与图注](PAPER_FIGURE_INDEX.md) · [接口](API.md) · [统一交互规范](INTERACTION_GUIDELINES.md)

引导层包含快速入门、八项任务教程、上下文帮助及六项 Methods 交互演示。`guideContent.ts` 集中定义双语步骤，`Guide.tsx` 处理定位、进度保存和有效事件。冻结版本中，说明型步骤允许主动继续，操作型步骤等待实际计算、有效视图切换、具有真实 ID 的选择或下载完成。高开销科学任务区分处理中、缓存命中、失效、离线与失败。实际阶段由后端计算报告。[当前用户指南](USER_GUIDE.md) · [冻结教程测试](experiments/phase3a/tutorials.json)

## 3. 数据与方法

|切片|配对位点|RNA 特征数|另一组学及特征数|数据版本|
|---|---:|---:|---|---|
|人淋巴结|3,484|18,085|蛋白 31|[PRAGA v2](https://doi.org/10.5281/zenodo.14591305)|
|小鼠脾脏|2,568|32,285|蛋白 21|[SpatialGlue v3](https://doi.org/10.5281/zenodo.10362607)|
|小鼠胸腺|4,697|23,622|蛋白 51|[SpatialGlue v3](https://doi.org/10.5281/zenodo.10362607)|
|小鼠 P22 脑 ATAC|9,215|22,803|ATAC 70,152|[mTopic v2](https://doi.org/10.5281/zenodo.15471869)|
|小鼠 P22 脑 H3K27ac|9,370|23,342|H3K27ac 49,615|[mTopic v2](https://doi.org/10.5281/zenodo.15471869)|
|小鼠 P22 脑 H3K4me3|9,548|22,683|H3K4me3 46,285|[mTopic v2](https://doi.org/10.5281/zenodo.15471869)|

六张独立切片共 38,882 个配对位点。原始维度指完整发布矩阵的列数。算法以唯一条形码或 bin ID 比对模态位置及坐标。空间坐标沿用发布坐标约定，图中长度以发布坐标为单位。早期 Graph Lab 报告有一处将胸腺写作 Human Thymus。注册表、发布目录和原论文均指向小鼠胸腺。[数据与对齐说明](DATASET.md) · [SpatialGlue 原文](https://pmc.ncbi.nlm.nih.gov/articles/PMC11399094/)

### 表示与图构建

- RNA 以全行总量缩放至 10,000 后 `log1p`，检测过滤，选择至多 2,000 个高方差特征，列标准化后 PCA。蛋白质按数据策略应用 CLR 或保留发布矩阵，再列标准化及 PCA。ATAC 用稀疏 TF–IDF/LSI。组蛋白修饰按测序深度缩放，经低信息量过滤与稀疏 SVD。每次分析的实际特征数、有效维数等见切片结果 JSON。[实际算法](ALGORITHMS.md)
- 对每个模态 $m$，令 $B_m=Z_m/(\lVert Z_m\rVert_F/\sqrt n)$。融合向量 $F_i=\operatorname{Concat}_m(\sqrt{w_m}B_{m,i})$，其中 $w_m\geq0$ 且 $\sum_m w_m=1$。平方距离为 $\sum_m w_m\lVert B_{m,i}-B_{m,j}\rVert_2^2$。零权重块省略。
- 有向 KNN 采用真实发布坐标或分子表示的欧氏距离，排除自身。等距时按验证的位点顺序稳定排列。谱聚类取正邻边距离的中位数作为 $\sigma$，将有向边赋值为 $\exp[-(d/\sigma)^2/2]$，再以 $\max(W,W^\top)$ 对称化。K-means 使用 k-means++、Lloyd 迭代和 20 次初始化。UMAP 用于二维探索，评价计算在固定分子表示上完成。[UMAP](https://doi.org/10.21105/joss.00861)

### 局部网络与全组织邻域一致性

Network View 由中心位点与其一阶出邻居构成诱导子图。可扩展二阶邻居，最多显示 80 个点，优先保留一阶邻居。边由完整有向邻接表筛出，因此邻居之间也可以实际相连。差异色按同向边的集合成员确定。界面显示当前子图入度、出度，单图的边宽可由真实欧氏距离映射。力导向从稳定位置初始化，也可选择径向布局。网络位置表达拓扑，组织位置由原始空间图表达。两视图共用位点 ID。[实现](../src/localGraph.ts) · [拓扑视图](../src/GraphAdvanced.tsx)

每个位点 $i$ 的邻域一致性为 $J_i=|N_A(i)\cap N_B(i)|/|N_A(i)\cup N_B(i)|$。这里比较同一位置同一 K 下的有向出邻域。两集合的并集为空时记为缺失。图 5 使用固定 0–1 色阶。应用也提供当前范围、手动映射及百分位显示，所有摘要和导出仍取原始值。Jaccard 用于描述局部邻居重合。图对、K、坐标几何及输入表示都会改变分布。[科学分析说明](ADVANCED_ANALYSIS.md) · [Jaccard 图及导出](PAPER_FIGURE_INDEX.md)

Compare 首先按位点 ID 建立两分区的重合矩阵 $C_{ab}=\sum_i\mathbf{1}(y_i^A=a,y_i^B=b)$。匹配配色选择使 $\sum_a C_{a,\pi(a)}$ 最大的一对一匹配。保持各次分析的原始簇标签，桑基连线宽度使用共享位点数。图中位置对应同一切片上的分析分区，组织谱系未在本项目中测量。[Compare 匹配实现](../src/clusterAlignment.ts)

Cluster Inspector 从完整发布矩阵筛除检出不足或各非空分组均值相同的特征，按有方向的差值 $\Delta=\bar X_{\mathrm{in}}-\bar X_{\mathrm{out}}$ 降序排名。检出比例使用对应分组内 $X>0$ 的位点份额，其含义跟随发布矩阵的计数或信号定义。源矩阵单列、分组均值与检测比例均有 API 实测记录。[人淋巴结完整矩阵案例](experiments/phase3a/hln-api-example.json) · [六切片接口复核](experiments/phase3a/feature-api-regression.json)

## 4. 比较方案、评价与局限

每张切片先做 RNA、另一组学、50:50 融合与两种聚类算法的配对比较，默认 6 簇、种子 42，谱聚类 K=12。固定其他因素，改变权重 0/25/50/75/100%、种子 17/42/71、簇数 4/6/8、谱图 K=6/12/20。Jaccard 对空间、两种组学及等权融合四种图的六对组合，在三种 K 下逐点计算。每一行比较限制在同一切片的配对位点集合。

- **共同几何空间的内部指标**。各分区统一在该切片的等权融合表示上计算 silhouette、Davies–Bouldin 及 Calinski–Harabasz。silhouette 使用固定种子一次无放回抽取 2,048 点，同一切片各分区共用这批位置。后两项使用全部配对位点。这是所选几何空间下的描述，等权空间会影响不同权重的相对排序。
- **空间同簇比例**。用 K=12 的空间出邻域算真实同簇边比例，并减去在保持每簇规模的标签随机排列下的理论期望 $\sum_c n_c(n_c-1)/(n(n-1))$。用于描述空间聚集程度。有组织结构的切片中，逐点观察有关联。报告保留为描述性比较。
- **分区一致性与种子稳定性**。对相同位点的两个预测结果计算 ARI 和算术平均归一化 NMI。对种子组合比较时固定算法、表示与簇数。使用真实参考标签的外部 ARI/NMI 单独报告。[Hubert 与 Arabie](https://doi.org/10.1007/BF01908075) · [Vinh 等](https://www.jmlr.org/papers/v11/vinh10a.html) · [Rousseeuw](https://doi.org/10.1016/0377-0427(87)90125-7)
- **参考标签复核**。HLN 的 PRAGA 文本有 3,484 个整数、10 个编号，缺少可核验的位点映射。SpatialGlue 官方教程指向另一个可能含参考注释的 Google Drive 目录，实际读取返回登录页。UCSC 的 P22 ATAC 表能与 9,215 个位点按 ID 对齐，字段为 RNA 和 ATAC 的两组预测簇。脾脏、胸腺和三张脑切片源矩阵的观测字段也逐一检查。当前外部 ARI/NMI 无可用条目，候选证据的出处可由下列链接查阅。[标签审计](experiments/phase3a/verification.json) · [SpatialGlue 官方教程](https://spatialglue-tutorials.readthedocs.io/en/latest/Tutorial%201_data%20integration%20for%20human%20lymph%20node%20%2810x%20Genomics%20Visium%2C%20in-house%20data%29.html) · [UCSC 元数据](https://cells.ucsc.edu/brain-spatial-omics/p22-atac/meta.tsv)
- **资源与可解释性**。最初的无时限试跑在胸腺谱聚类上长时间没有返回。正式复跑设置谱聚类单次任务预算 45 秒，包含该进程当次所需的加载、建图和计算。超时及图连通性拒绝保持缺失并列原因。各切片进程并行执行，墙钟时间仅作诊断。组织切片、实验体系和表示异质，结论按切片呈现。簇内外均值差及检出比例来自完整发布矩阵，供探索性解释。

结果表以 `m1` 表示 RNA，`m2` 表示另一种实测组学，`wXX` 表示 RNA 权重百分比。位点结果按 ID 对齐，标签 CSV 以 0 为首个中性编号，图例从 1 开始显示。矩阵的预测列名由 `run` 关联到参数表。CSV 中缺失的分数保留为空，失败原因见 `status` 和 `reason`。摘要题注采用实际采样切片与参数，不合并不同切片的坐标。[逐位点输出和聚合表](experiments/phase3a/)

## 5. 实测结果与论文表述

全套实验有 **264 条配置记录，227 条产生有效分区**。36 条主要设置中 31 条可用。114 条 K-means 配置均返回结果。150 条谱聚类配置中 113 条成功，35 条超过 45 秒，2 条因实际得到的不同簇数量少于请求值而被拒绝。纯单模态和权重端点之间存在等价设置，故在配置表中分别保留。相同预处理、输入与参数的计算复用缓存。共有 252 项有效分区比较、108 份图对与 K 组合摘要，覆盖 699,876 个逐位点 Jaccard 值。[完整参数与运行状态](experiments/phase3a/metrics.csv) · [预测比较](experiments/phase3a/comparisons.csv) · [邻域统计](experiments/phase3a/neighborhood.csv)

|切片|有效配置 / 44|RNA silhouette|另一模态 silhouette|50:50 融合 silhouette|空间 vs. 另一组学，Jaccard 均值|Jaccard 零值比例|
|---|---:|---:|---:|---:|---:|---:|
|人淋巴结|42|0.0692|0.0804|0.1037|0.04119|49.45%|
|小鼠脾脏|44|0.0161|0.0547|0.0582|0.01770|70.09%|
|小鼠胸腺|34|0.0806|0.1106|0.1732|0.00138|96.83%|
|小鼠脑 ATAC|31|0.0630|0.0545|0.0816|0.00473|91.43%|
|小鼠脑 H3K27ac|38|0.1104|0.0132|0.1069|0.00230|95.31%|
|小鼠脑 H3K4me3|38|0.1102|0.0048|0.1245|0.00173|96.46%|

表中 silhouette 仅列 K-means 主要设置。等权结果在六张切片中的五张高于该切片两个单模态结果，但指标本身在等权融合空间上计算。H3K27ac 切片的 RNA 数值略高于等权结果。论文宜将这些结果表述为固定评价空间内的分区差异。胸腺等权谱聚类给出 0.6842 的 silhouette，其中一个簇有 4,684/4,697 个位点，最小簇只有 2 个位点，空间同簇超出随机排列期望的比例接近零。这个实例适合展示为何需要结合簇规模和空间统计共同解读内部指标。[主要指标图与权重敏感性](PAPER_FIGURE_INDEX.md)

Jaccard 列使用 K=12 和原始值。六张切片的零值比例为 49.45%–96.83%，说明固定色阶的低色区集中是实测分布的结果。在三张脑切片中均值低于 0.005。这个结果仅观察空间坐标近邻与所选组学分子表示近邻的集合重合，数据来源、空间几何和邻域定义均影响数值。[固定量纲空间图](figures/phase3a/fig05-spatial-jaccard.svg)

## 6. 任务教程证据

|教程|主要真实动作|
|---|---|
|探索空间表达|切换模态、搜索 CD3E、缩放、按坐标点击一个真实位点|
|分析 KNN 邻域|切换 K 和图类型，选择真实位点，打开差异图、一致性热图和 Network View|
|完成多组学聚类|运行单模态、调整簇数及融合权重、完成 Compare|
|用分子特征解释聚类|选簇、排名、搜索源矩阵、热图、气泡图及箱线图|
|选择并保存空间区域|矩形选取、查看、保存、清除、恢复并核对 CSV 位点数量|
|比较分析结果|统一与匹配色板、重复结果视图、桑基连线高亮及组成图|
|恢复并导出结果|历史命名、改参、恢复并加入 Compare，验证 SVG、CSV、JSON|
|导入 H5AD 数据集|下载、导入并打开合成教学样例，验证真实导入流程后归档该样例|

开发者脚本在真实 Chrome 浏览器、1440×900、Reduced Motion 下用隔离会话执行。报告记录动作步骤和科学 API 返回，单独保存每项终态截图。独立参与人数为 0。任务完成率、学习时长、SUS 和可用性验收待独立测试。[逐项报告](experiments/phase3a/tutorials.json) · [测试脚本](../tests/phase3a-tutorials.mjs)

## 7. 复现和参考文献

在本机单线程数值库配置下，跨两次独立运行复核了人淋巴结的 42 个和小鼠脾脏的 44 个可用分区。共有 86 个标签向量在同一位点顺序下逐项相同。人淋巴结的 3,484 个等权 K-means 标签另与运行中的 FastAPI 逐点一致，空间与蛋白图在 K=12 的 3,484 个 Jaccard 值由 API 出邻接表独立复算一致。生产构建、18 项 Python 单测及 9 项前端科学和几何单测通过。[重复计算](experiments/phase3a/repeat-check.json) · [API 对照](experiments/phase3a/hln-api-example.json)

在项目根目录、按 README 准备发布数据和后端环境后执行。

```powershell
$env:OMP_NUM_THREADS='1'
$env:OPENBLAS_NUM_THREADS='1'
$env:MKL_NUM_THREADS='1'
$env:NUMBA_NUM_THREADS='1'
.venv/Scripts/python.exe -m scripts.phase3a_run
.venv/Scripts/python.exe -m scripts.phase3a_verify --api http://127.0.0.1:8000
node tests/phase3a-tutorials.mjs
```

绘图脚本使用 Matplotlib 3.10.7。从实验结果目录独立读取数据，写入 SVG 及 300 dpi PNG。绘图可在独立环境运行 `python -m scripts.phase3a_figures`。[图表索引](PAPER_FIGURE_INDEX.md)

- Long 等，2024，*Deciphering spatial domains from spatial multi-omics with SpatialGlue*，Nature Methods 21，1658–1667。用于数据采集背景、胸腺物种和相关方法。[论文](https://doi.org/10.1038/s41592-024-02316-4)
- Huang 等，2025，*PRAGA: Prototype-aware Graph Adaptive Aggregation for Spatial Multi-modal Omics Analysis*，AAAI。用于 HLN 版本背景和相关工作。[论文](https://doi.org/10.1609/aaai.v39i1.32010)
- Zhang 等，2023，*Spatial epigenome–transcriptome co-profiling of mammalian tissues*，Nature 616，113–122。用于脑切片实验来源。[论文](https://doi.org/10.1038/s41586-023-05795-1)
- Ben-Chetrit 等，2023，*Integrated protein and transcriptome spatial profiling*，Nature Biotechnology。用于小鼠脾脏 SPOTS 背景。[论文](https://pmc.ncbi.nlm.nih.gov/articles/PMC10272089/) · [GEO](https://www.ncbi.nlm.nih.gov/geo/query/acc.cgi?acc=GSE198353)
