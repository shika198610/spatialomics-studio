# SpatialOmics Studio 产品导览

[English](PRODUCT_TOUR.md) · [在线演示](https://47.76.105.236/) · [数据集](https://47.76.105.236/#/datasets) · [教师快速验收](COURSE_DEMO.zh-CN.md) · [完整课程录像](showcase/course-demo.mp4)

沿一张人淋巴结切片体验空间表达、邻域、聚类和结果比较。平台提供六张公开组织切片，包含 RNA 与蛋白质、ATAC 或组蛋白修饰配对的数据。课程演示计划于 **北京时间 2027 年 1 月 10 日 23:00** 停止。

## 1. Explore 空间表达

查看基因或蛋白信号在组织上的分布。切换 RNA 与蛋白质，选择特征，再在配对视图点选位点。两个视图显示同一个实测位点，智能捕捉帮助在密集画布上定位附近位点。两个模态的表达图例应分别解读。

[打开人淋巴结工作台](https://47.76.105.236/#/workspace/hln) → **Explore** · [观看或下载 Explore 短演示](showcase/01-explore.mp4) · [原尺寸截图](screenshots/paper-platform/explore.png)

## 2. Graph Lab 交互邻域分析

检查组织中彼此靠近的位点，在分子表示中是否也是邻居。选中真实位点，调整 **K**，再比较空间图与组学图。差异视图区分各图独有边和共同边，一致性热图展示全切片 Jaccard，局部网络保留实际有向连边。网络节点的位置来自布局，真实组织位置在空间图中查看。

![Graph Lab 在选中位点展示两类出邻域及共享边](screenshots/paper-platform/graph-lab-spatial.png)

[打开人淋巴结工作台](https://47.76.105.236/#/workspace/hln) → **Graph Lab** · [观看或下载 Graph Lab 短演示](showcase/02-graph-lab.mp4) · [局部网络](screenshots/paper-platform/graph-lab-network.png) · [Jaccard 热图](screenshots/paper-platform/graph-lab-jaccard.png)

<details>
<summary>展开短动画</summary>

![Graph Lab 从空间邻域重合热图切换到局部网络](showcase/02-graph-lab-preview.gif)

</details>

## 3. Clustering 多组学聚类

判断同时使用两种模态时，切片会得到怎样的分区。选择加权融合和 K-means，调整权重或种子，运行后对照空间图与 UMAP。打开簇特征检查器，搜索真实测量特征并查看其分布，用于解释预测分组。

[打开人淋巴结工作台](https://47.76.105.236/#/workspace/hln) → **Clustering** · [观看或下载聚类短演示](showcase/03-clustering.mp4) · [空间图与 UMAP](screenshots/paper-platform/clustering.png) · [簇特征统计](screenshots/paper-platform/clustering-feature-analysis.png)

## 4. Compare 分区比较

查看从 RNA 或蛋白质单模态切换至等权融合后，哪些位点仍分在一起。先并排阅读三张空间图，再查看重合矩阵或桑基图。矩阵与连线宽度对应共享位点数。**簇匹配配色**依据位点重合对齐显示颜色，各次运行的原始簇标签保留在结果与导出中。

[打开人淋巴结工作台](https://47.76.105.236/#/workspace/hln) → **Compare** · [观看或下载比较短演示](showcase/04-compare.mp4) · [空间对照](screenshots/paper-platform/compare-spatial.png) · [重合矩阵](screenshots/paper-platform/compare-overlap.png) · [桑基图](screenshots/paper-platform/compare-sankey.png)

## 5. ROI 与复现工作流

在组织图上用矩形或套索圈选，命名并保存区域。模块默认独立保存状态。需要继续分析同一区域时，可在 ROI 管理器主动发送，或通过工具栏打开 ROI 联动。从**分析历史**恢复已记录的运行，再用**导出数据**保存可用的位点 ID、标签和参数。已保存的 ROI 与分析历史存于当前浏览器。

[打开人淋巴结工作台](https://47.76.105.236/#/workspace/hln) · [观看或下载 ROI 短演示](showcase/05-roi-workflow.mp4) · [ROI 跨模块传递截图](screenshots/paper-platform/roi-workflow.png) · [导出指南](EXPORT_GUIDE.md)

## 6. Learn 学习与任务引导

按需选择**快速入门、任务教程、分析案例、科学方法**。打开任务后，引导浮窗在真实工作台上指向需要操作的控件。完成操作后可自动推进，也可点**下一步**手动浏览。分析案例打开真实数据和已记录的参数。

[打开 Learn](https://47.76.105.236/#/learn) · [观看或下载 Learn 短演示](showcase/06-learn.mp4) · [Learn 总览](screenshots/paper-platform/learn.png) · [引导浮窗截图](screenshots/paper-platform/guided-tutorial.png)

## 科研案例：人淋巴结 RNA 与蛋白质联合分析

**分析问题。** 对同一个实测位点，组织坐标上的邻居与蛋白质表示上的邻居有多重合？两种组学等权融合后，预测分区怎样变化？

1. 打开[人淋巴结](https://47.76.105.236/#/workspace/hln)。该切片来自 [PRAGA v2](https://doi.org/10.5281/zenodo.14591305)，包含 **3,484 个配对位点**。在 **Explore** 搜索 RNA 特征 `CD3E`，再选实测蛋白特征 `CD163`，用配对图检查同一组织位置，并分别读取两张图的图例。
2. 进入 **Graph Lab**，设 **K = 12**，比较**空间图**和**蛋白图**。选一个位点，记录位点 ID、共同邻居和逐点 Jaccard。冻结实验中，该图对在全片的平均 Jaccard 为 **0.04119**，**49.45%** 的位点没有共同邻居。
3. 进入 **Clustering**，设 **K-means、6 簇、随机种子 42、RNA:蛋白质 = 50:50**，比较空间分区与 UMAP。如浏览器已有记录，可从分析历史恢复同一配置。
4. 进入 **Compare**，比较同批位点的 RNA、蛋白质与等权融合分区。冻结结果中，融合与 RNA 的调整兰德指数为 **0.4918**，与蛋白质的值为 **0.4213**。点重合矩阵或桑基图中的对应关系，进一步查看具体分区如何重合。
5. 在组织图上保存一个命名 ROI，再主动传递或联动到下一模块。导出 ROI 位点、聚类标签与参数。用带位点 ID 的文件和图件记录本次分析。

该案例演示如何检查分区一致性与复跑记录。六张切片缺少经核实的逐位点参考标签，现有指标用于描述结果之间的关系，生物学准确性需要独立标注检验。[冻结实验表与校验清单](experiments/phase3a/) · [评价方法及限制](PAPER_MATERIALS.md)

## 录屏与论文配图

短片取自真实工作台操作，剪辑用于缩短等待或衔接视图，镜头间隔不能用于估计计算耗时。若 GitHub 打开文件页，可点 **Download raw file**。 [完整 3 分 08 秒课程录像](showcase/course-demo.mp4)录制于正式发布前，片尾字幕保留了当时的状态，当前访问入口以本页为准。

[短片时长、来源和剪辑说明](showcase/README.md) · [高清截图及推荐论文图注](screenshots/paper-platform/README.md) · [本地完整版](../README.zh-CN.md#快速启动)
