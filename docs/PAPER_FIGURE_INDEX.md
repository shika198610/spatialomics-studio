# Phase 3A · 论文图表索引

图 1–7 的 SVG 可用于论文排版，另附 300 dpi PNG。配色与数值的含义见各图注。界面截图与教程证据为真实运行记录。图号可随论文结构调整。[生成脚本](../scripts/phase3a_figures.py) · [完整实验设计](PAPER_MATERIALS.md)

|编号|建议位置|文件和数据|建议图注|
|---|---|---|---|
|图 1|系统架构|[SVG](figures/phase3a/fig01-architecture.svg) · [PNG](figures/phase3a/fig01-architecture.png)|完整发布矩阵和浏览资源分别进入计算与可视化路径。工作台按统一位点标识同步视图、ROI 与导出。|
|图 2|主要实验|[SVG](figures/phase3a/fig02-primary-metrics.svg) · [PNG](figures/phase3a/fig02-primary-metrics.png) · [结果表](experiments/phase3a/metrics.csv)|六切片的 6 簇、种子 42 主要设置。在固定等权表示上比较 silhouette，以空间图比较高于标签置换期望的同簇邻边比例。缺失点的原因见结果表。|
|图 3|权重敏感性|[SVG](figures/phase3a/fig03-weight-sensitivity.svg) · [PNG](figures/phase3a/fig03-weight-sensitivity.png) · [结果表](experiments/phase3a/metrics.csv)|RNA 权重从 0% 到 100%，另一模态权重互补。纵轴统一在 50:50 表示上评价。折线间断的位置对应缺失结果。|
|图 4|种子稳定性|[SVG](figures/phase3a/fig04-seed-stability.svg) · [PNG](figures/phase3a/fig04-seed-stability.png) · [两两比较表](experiments/phase3a/comparisons.csv)|每图汇集固定数据、表示、算法和簇数后，在三个种子中两两比较所得的 ARI。蓝为 K-means，棕为谱聚类。箱线图汇集描述性运行结果，同一切片的点和种子比较具有依赖关系。|
|图 5|空间图与邻域一致性|[SVG](figures/phase3a/fig05-spatial-jaccard.svg) · [PNG](figures/phase3a/fig05-spatial-jaccard.png) · [分布统计](experiments/phase3a/neighborhood.csv)|真实组织坐标上显示空间图与非 RNA 组学图的有向 KNN Jaccard，K=12，共用 0–1 色阶。标题显示原始均值和零值比例。|
|图 6|结果对比案例|[SVG](figures/phase3a/fig06-hln-partitions.svg) · [PNG](figures/phase3a/fig06-hln-partitions.png) · [位点标签](experiments/phase3a/hln-labels.csv.gz)|人淋巴结 RNA、蛋白质和等权融合在 K-means 下的三个分区。相同颜色表示相同局部编号，每个分区的编号独立。|
|图 7|局部有向网络|[SVG](figures/phase3a/fig07-local-topology.svg) · [PNG](figures/phase3a/fig07-local-topology.png) · [边表](experiments/phase3a/hln-local-edges.csv)|展示距人淋巴结组织坐标质心最近的位点及其在空间与蛋白质图中的一阶出邻居。径向位置表示拓扑。箭头表示真实边方向，与中心连接的边加深。|
|图 8A–C|Graph Lab 界面|[真实位点邻域](screenshots/phase2d1/v051-graph/after-spatial-detail.png) · [局部网络](screenshots/phase2d1/v051-graph/after-network.png) · [热图与局部覆盖](screenshots/phase2d1/v051-graph/after-agreement.png)|Graph Lab 空间与拓扑视图共享中心位点。局部拓扑保留诱导子图中实际存在的有向边。应用截图使用界面内参数。|
|图 9A–C|统一交互、引导与知识说明|[教程中心](screenshots/phase2d1/v051-tutorial-center.png) · [实际步骤](screenshots/phase2d1/v051-tutorial-live.png) · [Methods Jaccard](screenshots/phase2d1/v051-method-jaccard.png)|集中任务列表定位控件，计算和选择事件推进操作型步骤。Methods 教学示意与实际组织分析有各自的来源标记。|
|图 S1|八项教程的功能验收|[Chrome 日志](experiments/phase3a/tutorials.json) · [八项 Chrome 终态截图](screenshots/phase3a-tutorials/)|在隔离的 Chrome 会话中完成真实操作与输出校验。导入教程使用合成教学样例。该材料记录开发者端到端测试。|
|表 1|数据集与配对核验|[组学维度与出处](PAPER_MATERIALS.md#3-数据与方法) · [散列与版本](experiments/phase3a/manifest.json)|位点 ID、坐标、每模态特征数和来源版本。不同脑切片记录为独立切片。|
|表 S1–S3|补充定量材料|[内部及空间指标](experiments/phase3a/metrics.csv) · [预测一致性](experiments/phase3a/comparisons.csv) · [全套 Jaccard 摘要](experiments/phase3a/neighborhood.csv)|保留算法、种子、簇数、权重、谱图 K 与每条运行状态。ARI 和 NMI 比较同切片的预测分区。|

每个切片另有 `<id>-labels.csv.gz` 和 `<id>-jaccard.csv.gz`，包含位点 ID、发布坐标与各次结果，可直接复绘。示例局部网络的 `<id>-local-nodes.csv`、`<id>-local-edges.csv` 记录真实顶点、边向和图归属。数值与论文图放在各自的目录。[结果目录](experiments/phase3a/)
