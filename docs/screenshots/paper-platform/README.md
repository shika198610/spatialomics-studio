# SpatialOmics Studio 论文配图索引

[产品导览](../../PRODUCT_TOUR.zh-CN.md) · [教师快速验收](../../COURSE_DEMO.zh-CN.md) · [冻结科学图表索引](../../PAPER_FIGURE_INDEX.md)

本目录收录真实工作台截图。原尺寸画面用于排版或裁切，`platform-overview.png` 由四张真实界面按相同版式组合。图注中的簇均指分析所得的预测分区。配对表达图各有色阶，空间位置和网络布局坐标需分别解读。涉及数据许可和衍生图署名时，请保留原始研究、数据发布记录及转换说明。[数据来源与许可](../../DATA_LICENSES.md)

| 文件 | 模块 | 数据集与设置 | 主要展示内容与推荐图注 |
| --- | --- | --- | --- |
| [platform-overview.png](platform-overview.png) | 工作台总览 | 人淋巴结，四张图来自各模块已有的实际运行 | SpatialOmics Studio 工作台。（a）配对表达。（b）组织位置与局部网络。（c）空间分区与 UMAP。（d）分区重合矩阵。 |
| [datasets.png](datasets.png) | Datasets | 六张注册切片，默认数据集列表 | 真实组织切片目录。每张卡片附组织、模态和数据来源。 |
| [explore.png](explore.png) | Explore | 人淋巴结，RNA CD74 与蛋白 CD163 | 两种模态在同一切片上的实测特征。点选通过位点 ID 对齐，两侧连续色阶分别显示。 |
| [graph-lab-spatial.png](graph-lab-spatial.png) | Graph Lab | 人淋巴结，空间图与蛋白图，K = 9 | 同一位点在两种距离定义下的出邻居。图例区分独有边与共同边，此位点在该设置下无共同邻居。 |
| [graph-lab-network.png](graph-lab-network.png) | Graph Lab | 人淋巴结，空间与蛋白局部图，K = 9 | 以选中位点为中心的实际有向子图。左侧为组织坐标，右侧为局部拓扑。 |
| [graph-lab-jaccard.png](graph-lab-jaccard.png) | Graph Lab | 人淋巴结，空间图与蛋白图逐点 Jaccard | 组织坐标中的近邻集合重合图。检查器报告原始系数和分布。色阶以图中标注为准。 |
| [clustering.png](clustering.png) | Clustering | 人淋巴结 RNA，K-means，6 簇 | 同一分区在组织位置和低维表示中的两种视图。 |
| [clustering-feature-analysis.png](clustering-feature-analysis.png) | Clustering | 人淋巴结 RNA，K-means，6 簇、种子 42，带已选 ROI | 组织图与簇特征热图对照。颜色和分组按图中测量与预测标签解读。 |
| [compare-spatial.png](compare-spatial.png) | Compare | 人淋巴结，RNA、蛋白与 50:50 融合 | 同一组位点上的三种预测分区。各运行保留自己的簇标签。 |
| [compare-overlap.png](compare-overlap.png) | Compare | 人淋巴结，预测分区重合视图 | 根据共享位点生成的簇重合矩阵与对应组织位置。 |
| [compare-sankey.png](compare-sankey.png) | Compare | 人淋巴结，预测分区桑基视图 | 连线宽度反映同一切片内各分区间的共享位点数量。 |
| [roi-workflow.png](roi-workflow.png) | ROI | 小鼠胸腺，由 Explore 传到 Clustering 的矩形 ROI | ROI 传递后的边界、组织分区与 UMAP 高亮。 |
| [analysis-history.png](analysis-history.png) | 历史与导出 | 人淋巴结，恢复与导出教程终态 | 恢复、比较及导出任务的端到端验证画面。 |
| [learn.png](learn.png) | Learn | 学习入口总览 | 快速入门、任务教程、真实分析案例及方法说明四个入口。 |
| [guided-tutorial.png](guided-tutorial.png) | Learn / Explore | 人淋巴结，空间表达任务 | 引导浮窗指向真实工作台控件，展示可执行的特征探索步骤。 |

平台截图展示功能与状态。统计结果、轴单位及精确实验设置请引用对应的[冻结指标表和图表](../../experiments/phase3a/)及[图表说明](../../PAPER_FIGURE_INDEX.md)。
