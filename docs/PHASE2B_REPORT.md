# SpatialOmics Studio v0.3 · Phase 2B 验收报告

**回退检查点**　`v0.2.0` · `bf2f03e`  
**本地验收**　[工作台](http://127.0.0.1:5173/#/workspace) · [生产预览](http://127.0.0.1:4177/) · [后端健康检查](http://127.0.0.1:8000/api/health)

## 功能与架构

- Graph Lab 支持空间、RNA、ADT 和融合 KNN；局部显示（默认）、全局无向边抽样、完整图统计与双空间视图共享位点/相机。
- Clustering 支持 K-means、谱聚类、单模态及固定权重融合。空间与真实二维 UMAP 通过位点 ID 联动。图例展示簇大小与比例并支持突出选中簇。正在计算、完成、失败、参数已过期及缓存状态源自实际请求。
- Compare 在同组参数下显示一至三组可选结果，当前切片默认展示 RNA、蛋白质和融合。预测结果间使用 ARI/NMI。Guided Analysis 复用上述参数、结果及本地接口，支持按序预处理、可跳过的构图、聚类和比较。
- 前后端共用数据集与模态注册表。RNA、Protein 适配器提供同序位点 ID、特征表示和处理记录。空间图只读公共坐标，其他通用算法接受标准表示。任意数量模态可传入非负权重映射，正权重按比例归一，筛除零权重块后拼接。参见 [扩展指南](EXTENSIBILITY.md)。
- Vite 同源转发至 FastAPI。服务加载和校验本地 H5AD，限制并发计算，缓存 PCA、稀疏图、分组、UMAP 与响应。前端通过同序位点 ID 校验结果。后端未连接时，仍可选择切片和浏览表达。

|真实切片|有效位点|完整 RNA / ADT|入选 RNA / ADT|PCA RNA / ADT|
|---|---:|---:|---:|---:|
|Human Lymph Node|3,484|18,085 / 31|2,000 / 31|50 / 20|
|Mouse Spleen|2,568|32,285 / 21|2,000 / 21|50 / 20|
|Mouse Thymus|4,697|23,622 / 51|2,000 / 51|50 / 20|

以三个发布版本的完整 `X` 为输入，逐个核对原始文件摘要、CSR/稠密存储、位点、坐标和浏览数据同序映射。两套鼠源切片采用对应教程的 RNA 计数型处理和 ADT 逐位点 CLR。人类淋巴结 RNA 采用 PRAGA 发布代码中记录的计数型流程，ADT 因上游校正状态无法完整核实，采用发布 X 加特征标准化。全部模态最终按特征标准化并计算 PCA。完整字段审计、重复 ID 处理及胸腺坐标平移见 [数据说明](DATASET.md) 和 [算法说明](ALGORITHMS.md)。

空间 KNN 和特征 KNN 都使用欧氏距离，谱聚类输入为对称稀疏高斯相似度。融合先按平均平方范数平衡，再进行平方根权重拼接。其距离含义、种子、失败分支和接口契约见 [算法](ALGORITHMS.md) 与 [API](API.md)。

## 真实测试与耗时

Windows 环境使用 Node 26.9.0、npm 11.19.1、Python 3.12.14、FastAPI 0.128.0、Uvicorn 0.40.0、SciPy 1.16.3、scikit-learn 1.7.2、umap-learn 0.5.9.post2、NumPy 2.3.5、h5py 3.15.1 和 Numba 0.62.1。详见 [依赖清单](../backend/requirements.txt)。Playwright Core 1.56.1 驱动 Chrome 158.0.8127.108。

下表来自通用架构上线后重新运行的 [机器可读基准](experiments/phase2b-benchmarks.json)。K=6、聚类数 6、种子 42、等权融合。比较复用之前已算的聚类。首个 HLN RNA UMAP 包含初始化开销；后续谱聚类复用同一 RNA 的 UMAP。

|切片|空间 KNN 有向 / 无向边|空间 KNN|RNA K-means + UMAP|ADT K-means + UMAP|融合 K-means + UMAP|Compare（复用分组）|
|---|---:|---:|---:|---:|---:|---:|
|HLN|20,904 / 12,189|0.557 s|7.586 s|3.354 s|3.766 s|7.67 ms|
|脾脏|15,408 / 9,023|0.302 s|2.632 s|2.304 s|2.682 s|5.70 ms|
|胸腺|28,182 / 18,433|0.565 s|5.387 s|4.517 s|5.740 s|9.57 ms|

HLN 等权融合示例输出 1,471、1,067、240、289、362、55 个位点的六个探索性簇。对应 RNA 与融合预测间 ARI 约 0.492，NMI 约 0.529。源数据无经验证的真值标签，数值用于描述划分一致性。三套 RNA 谱聚类实际采用的特征图均连通，复用 UMAP 时分别耗时 0.839、0.766 和 1.845 s。胸腺空间图在 K=6 时有两个连通分量。

## 验证与论文素材

- TypeScript 严格检查、Vite 生产构建通过。Python 单元测试通过 6 项，包括完整矩阵、等距邻居、稀疏相似度、谱聚类失败路径、缺失与损坏数据、单/双模态注册、乱序和坐标错配，以及合成三模态融合、权重归一化、边界权重和未实现适配器。这些合成用例用于软件验证。
- HTTP 校验对每套真实数据运行四种图、三个 K-means 配置、RNA 谱聚类、三种 UMAP 和默认 Compare。还验证了选择视图、自定义权重归一、缓存、非法参数与未知模态。原浏览资产未更改，逐值复验继续通过。
- Chrome 在生产预览中验证了 K 重算、邻边、双图、各聚类模态、谱聚类、权重变更、UMAP 联动、Compare、引导流程、双语、切片切换与过时请求隔离。原有站点回归通过。开发预览中的合成注册表验证了单模态和三模态控件，独立的断连预览验证了表达浏览的降级路径。Windows 联合启动脚本以备用端口实测通过。Safari、Firefox 和真实触屏设备未实测。
- [HLN 完整分析响应](experiments/hln-fusion-kmeans.json) 保留预处理特征清单、软件与分析源码摘要、数据 SHA-256、位点 ID、标签、二维坐标、参数与耗时，可用 `python tests/check_analysis_api.py --save` 重新生成。
- [系统运行与部署说明](../README.md) · [算法流程](ALGORITHMS.md) · [API](API.md) · [实际截图](screenshots/phase2b/) · [实际网站操作录屏，13.44 秒](screenshots/phase2b/analytical-workspace.webm)

|截图|文件|
|---|---|
|空间 KNN 与 RNA KNN|[空间图](screenshots/phase2b/01-spatial-graph.png) · [RNA 图](screenshots/phase2b/02-rna-graph.png)|
|局部邻域与双图|[邻域](screenshots/phase2b/03-neighborhood.png) · [对比图](screenshots/phase2b/04-graph-comparison.png)|
|单模态聚类|[RNA](screenshots/phase2b/05-rna-clusters.png) · [Protein](screenshots/phase2b/06-protein-clusters.png)|
|融合、权重与联动|[权重](screenshots/phase2b/07-fusion-weight.png) · [融合聚类](screenshots/phase2b/08-fusion-clusters.png) · [联动 UMAP](screenshots/phase2b/09-linked-umap.png)|
|比较与引导|[Compare](screenshots/phase2b/10-compare.png) · [引导分析](screenshots/phase2b/11-guided.png) · [中文工作台](screenshots/phase2b/12-workspace-zh.png)|

## 限制与交接

本阶段区分图的科学边数与全局渲染上限。高分辨率切片需要重新评估精确距离、缓存及传输成本。源 ADT 处理细节与标签仍是主要科学不确定性。外部准确率、正式实验、图表或标签导出、适应性融合及可选高级邻域比较留至后续阶段。优先建议 Phase 3 核查参考标签来源，对预处理和权重做敏感性分析，并加入评价和导出。当前停在 Phase 2B，等待负责人验收。

