# SpatialOmics Studio 教师快速验收

[打开课程演示](https://47.76.105.236/) · [直达人淋巴结](https://47.76.105.236/#/workspace/hln) · [产品导览](PRODUCT_TOUR.zh-CN.md) · [完整 3 分 08 秒录像](showcase/course-demo.mp4) · [GitHub 源码与 v1.0.0](https://github.com/shika198610/spatialomics-studio/releases/tag/v1.0.0)

SpatialOmics Studio 是空间多组学分析工作台，可在同一张组织切片上查看不同分子测量，比较邻域和预测分区，并导出带位点 ID 与参数的结果。演示内置 **6 张公开切片、38,882 个配对位点**，无需安装或上传数据即可体验。课程演示计划于 **北京时间 2027 年 1 月 10 日 23:00** 停止。

## 建议体验顺序（约 5–10 分钟）

| 步骤 | 到哪里 | 可以检查什么 |
| --- | --- | --- |
| 1 | [Datasets](https://47.76.105.236/#/datasets) 选择 **Human Lymph Node** | 核对切片来源、模态和 3,484 个配对位点。 |
| 2 | **Explore** | 搜索 RNA 特征 `CD3E`，切到配对视图。任点一个位点，查看另一视图是否定位到同一组织位置。 |
| 3 | **Graph Lab** | 先按空间图点选位点，再改 K 或比较蛋白图。切换差异视图或 Jaccard 热图，检查共同邻居。 |
| 4 | **Clustering** | 选择加权融合及 K-means，尝试 50:50、6 簇、种子 42。对照空间分区和 UMAP，可继续查看簇特征。 |
| 5 | **Compare** | 并排查看 RNA、蛋白质和融合分区。切到重合矩阵或桑基图，查看共享位点数。 |
| 6 | [Learn](https://47.76.105.236/#/learn) | 打开任务教程或真实分析案例，查看操作引导。 |

时间有限时，优先体验 **Graph Lab 的局部邻域差异**、**融合后空间分区与 UMAP 的联动**，以及 **Compare 的簇重合矩阵和桑基图**。每项都有[短演示与对应界面截图](PRODUCT_TOUR.zh-CN.md)。

## 版本与复现

- **在线课程演示**使用 v0.5.2 产品界面及注册数据，支持 KNN、K-means、权重融合、UMAP、特征解释、结果比较及导出。**本地完整版**另支持 H5AD 导入、导入数据集归档与谱聚类。[本地运行说明](../README.zh-CN.md#快速启动)
- **冻结科学实验**使用 v0.5.1 基线，记录 264 条聚类配置、227 条有效分区和 108 组全组织邻域比较。现有分区重合用于描述预测结果之间的关系。验证组织域识别准确性需要独立逐位点标注。[实验数据与校验](experiments/phase3a/) · [复现与局限](PAPER_MATERIALS.md)
- 演示到期后，可使用[产品导览和录像](PRODUCT_TOUR.zh-CN.md)查看操作，或从[固定发布版源码](https://github.com/shika198610/spatialomics-studio/releases/tag/v1.0.0)在本地运行。
