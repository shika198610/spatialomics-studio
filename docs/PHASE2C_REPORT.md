# SpatialOmics Studio v0.4 · Phase 2C 验收报告

**本地回退点** `v0.3.0`（`3caca4d`）  
**运行** 在项目根目录配置 `backend/requirements.txt` 并运行 `scripts/start.ps1`。默认前端 `127.0.0.1:5173`，FastAPI `127.0.0.1:8000`。[完整运行说明](../README.md)

## 数据与模块

|内置切片|位点|RNA / 配对组学完整特征|实际入选 RNA / 配对组学特征|降维|
|---|---:|---:|---:|---|
|Human Lymph Node|3,484|18,085 / 31|2,000 / 31|PCA 50 / 20|
|Mouse Spleen|2,568|32,285 / 21|2,000 / 21|PCA 50 / 20|
|Mouse Thymus|4,697|23,622 / 51|2,000 / 51|PCA 50 / 20|
|Mouse Brain P22 — RNA + ATAC|9,215|22,803 / 70,152|2,000 / 70,152|PCA 50 / LSI 30|
|Mouse Brain P22 — RNA + H3K27ac|9,370|23,342 / 49,615|2,000 / 12,000|PCA 50 / SVD 30|
|Mouse Brain P22 — RNA + H3K4me3|9,548|22,683 / 46,285|2,000 / 12,000|PCA 50 / SVD 30|

- 三张新切片来自 mTopic v2（CC BY 4.0），固定使用分析前发布的完整 MuData。逐个核对全局条形码、组学索引、`obsmap` 和独立坐标表，保留所有配对位点。对三张切片的 **2,700,768 个浏览值**执行逐值回验。浏览侧只载入每模态 48 个特征及真实坐标。六张内置切片共 38,882 个已配对位点。[发布版本](https://zenodo.org/records/15471869) · [原始研究](https://www.nature.com/articles/s41586-023-05795-1) · [候选源与审计明细](DATASET.md)
- ATAC 使用稀疏峰 TF-IDF 和 LSI。P22 第一成分与发布峰总量的对数相关 r=0.967，按登记阈值剔除，保留成分 2–31。H3K27ac 和 H3K4me3 使用独立标记的峰计数，做深度归一、log1p、方差筛选和稀疏 SVD。[预处理方法](ALGORITHMS.md)
- 新增适配器输出同一格式的位点和特征表示，KNN、聚类、UMAP、固定权重融合与簇匹配沿用原实现。Graph Lab、Difference View、双视图、引导流程和 Compare 继续按注册声明生成控件。目录可按名称、组织、技术搜索及按物种和模态筛选。[扩展方式](EXTENSIBILITY.md)
- 可通过 CLI 导入单模态或配对 H5AD，并在目录中打开。实测以公开的淋巴结 RNA H5AD 做单模态导入、展示、聚类及注销案例。本地文件写入被 Git 忽略的目录。文件格式、链接、重复 ID 和坐标错配有独立测试。[导入示例及限制](IMPORT_GUIDE.md)

## 实测表现

|切片|首次空间 KNN，K=6|组学特征 KNN，K=6|等权融合 K-means + UMAP|配对组学谱聚类，K=18|
|---|---:|---:|---:|---:|
|RNA + ATAC|3.03 s|6.58 s|9.35 s|25.35 s|
|RNA + H3K27ac|3.09 s|6.53 s|8.80 s|35.13 s|
|RNA + H3K4me3|3.23 s|6.91 s|8.92 s|23.90 s|

数据为本机服务端计算时间，K-means 与谱聚类均设 8 簇、种子 42；表中谱聚类复用已计算的 UMAP。ATAC 首次全矩阵预处理约 13.81 秒。K=6 的图响应约 1.0–1.65 MB；缓存命中且无长请求排队时的本地 HTTP 往返多在 0.13–0.28 秒。后端混合负载峰值工作集约 1.60 GiB，含数据缓存和 Python/UMAP 运行时。浏览阶段下载约 2.1–2.25 MB 的独立切片 JSON。数据提取与分析代码依赖见 [依赖清单](../backend/requirements.txt)，各请求的时间、字节数和软件摘要见 [实测记录](experiments/phase2c-benchmarks.json)。

ATAC 等权融合的 8 簇分别有 1,332、1,260、1,510、1,807、649、170、639 和 1,848 个位点。RNA 与融合预测划分的一致性为 ARI 0.461、NMI 0.587。`RNA 30% / ATAC 70%` 使用同一对齐位点完成聚类和 UMAP。单 ATAC 权重的融合标签与直接运行 ATAC 相同。以上结果用于探索和复现，六张切片均无经核验可用于准确率评估的逐位点参考标签。

[ATAC 融合实测响应](experiments/brain-atac-fusion.json) · [H3K27ac](experiments/brain-h3k27ac-fusion.json) · [H3K4me3](experiments/brain-h3k4me3-fusion.json)

## 验收与材料

- TypeScript、Vite 生产构建、12 项 Python 测试和三项簇匹配测试通过。保留的三个原切片通过 HTTP 全链路回归，合计 1,089,415 个原浏览值逐值通过检查。
- Chrome 浏览器测试覆盖峰区间搜索、X 值、双视图、ATAC 邻域、Jaccard、UMAP、两种配色、中英文、H3K27ac/H3K4me3 和本地导入。Phase 2B.1 的自动提交、动画中断、减少动态效果和失败恢复通过回归。新切片逐个通过四种 KNN、各单模态 K-means/谱聚类、融合、UMAP 和 Compare 的 HTTP 测试。
- [14 张真实截图](screenshots/phase2c/) · [21.84 秒实际交互录屏](screenshots/phase2c/epigenomics-workspace.webm)

## 已知限制与 Phase 3A

已核查真实三组学研究及 NeMO 的处理子集合。本阶段尚未核实同时具备逐位点对齐、可接受格式和再分发许可的三模态小鼠切片，因此真实数据保持各自的双模态方案。三块权重与几何仍由合成矩阵测试。本地导入采用命令行，网页上传未纳入当前版本。对高分辨率数据，冷启动和谱聚类仍耗时较长。Safari、Firefox、实体触屏和超出当前位点规模的数据未实测。

Phase 3A 建议优先核实切片级脑区参考标签及其到条形码的映射，评估 LSI 深度处理和权重敏感性，再确定正式实验与结果导出格式。当前开发停在 Phase 2C，等待验收。
