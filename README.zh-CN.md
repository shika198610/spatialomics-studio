<img src="public/mark.svg" width="44" height="44" alt="SpatialOmics Studio 项目标志" />

# SpatialOmics Studio

空间多组学分析与可视化工作台。基于可靠配对的真实空间位点，探索分子表达、比较邻域和聚类，并导出可复现的分析结果。

**v1.0.0** · React 19、TypeScript、FastAPI、Docker · [MIT 许可证](LICENSE)

[在线演示](https://47.76.105.236/) · [快速启动](#快速启动) · [文档](#文档) · [科学方法](docs/ALGORITHMS.md) · [English](README.md)

![空间聚类与 UMAP 工作台](docs/screenshots/release/clustering.png)

当前课程演示运行 v0.5.2 产品界面，计划在 **北京时间 2027 年 1 月 10 日 23:00** 停止。演示版支持真实 KNN、K-means、融合、UMAP、解释、比较及导出。本地完整版另外提供 H5AD 导入、数据集归档和谱聚类。

## 科研工作流

- **Explore** 浏览配对表达，查询完整特征，选择、保存和转用组织 ROI。
- **Graph Lab** 比较空间及组学 KNN、真实局部网络拓扑和全组织邻域 Jaccard。
- **Clustering** 计算单模态和加权融合聚类，在空间图和 UMAP 中定位分区，并从完整矩阵读取聚类代表特征和 ROI 统计。
- **Compare** 使用空间图、重合热图、桑基图和匹配后差异图比较分区。Learn 提供八项任务教程，分析历史和多格式导出支持复现。

[首页](docs/screenshots/release/home.png) · [数据集](docs/screenshots/release/datasets.png) · [表达](docs/screenshots/release/explore.png) · [图分析](docs/screenshots/release/graph-lab.png) · [结果比较](docs/screenshots/release/compare.png) · [学习指南](docs/screenshots/release/learn.png)

## 数据

**6 张真实切片 · 38,882 个配对位点 · 4 类组学 · 4 个工作台模块**

| 组织切片 | 配对位点 | 模态 | 发布记录 |
| --- | ---: | --- | --- |
| 人类淋巴结 | 3,484 | RNA + 蛋白质 | [PRAGA v2](https://doi.org/10.5281/zenodo.14591305) |
| 小鼠脾脏 | 2,568 | RNA + 蛋白质 | [SpatialGlue v3](https://doi.org/10.5281/zenodo.10362607) |
| 小鼠胸腺 | 4,697 | RNA + 蛋白质 | [SpatialGlue v3](https://doi.org/10.5281/zenodo.10362607) |
| 小鼠脑 P22 | 9,215 | RNA + ATAC | [mTopic v2](https://doi.org/10.5281/zenodo.15471869) |
| 小鼠脑 P22 | 9,370 | RNA + H3K27ac | [mTopic v2](https://doi.org/10.5281/zenodo.15471869) |
| 小鼠脑 P22 | 9,548 | RNA + H3K4me3 | [mTopic v2](https://doi.org/10.5281/zenodo.15471869) |

仓库提供轻量浏览层。完整特征查询及科学计算需要通过脚本下载固定版本的源矩阵。[数据说明](docs/DATASET.md) · [数据许可](docs/DATA_LICENSES.md)

## 快速启动

准备 Node.js 22.12 或更新版本、Python 3.12 和 curl。在项目根目录执行命令。公开课程演示在 2 核 4 GiB 实例实测通过。本地完整版及大型 H5AD 导入需要根据实际数据和操作评估资源。

### Windows 一键启动

```powershell
npm.cmd ci
python -m venv .venv
./.venv/Scripts/python.exe -m pip install -r backend/requirements.txt
./.venv/Scripts/python.exe scripts/download_data.py
npm.cmd run build
```

双击 [Start SpatialOmics Studio.bat](<Start SpatialOmics Studio.bat>)，浏览器将打开 [localhost:4195](http://127.0.0.1:4195/)。需要时使用[停止](<Stop SpatialOmics Studio.bat>)或[重启](<Restart SpatialOmics Studio.bat>)脚本。

### Linux 或 macOS

```sh
npm ci
python3.12 -m venv .venv
.venv/bin/python -m pip install -r backend/requirements.txt
.venv/bin/python scripts/download_data.py
.venv/bin/python -m uvicorn backend.main:app --host 127.0.0.1 --port 8000
```

另开终端执行 `npm run dev -- --port 5173 --strictPort`，访问 [localhost:5173](http://127.0.0.1:5173/)。仅浏览内置表达时，执行 `npm ci` 和前端命令即可。

### Docker Compose

安装 Docker Engine 和 Compose v2，先按上述方式获取源矩阵。Windows 下将解释器改为 `.venv/Scripts/python.exe`。

```sh
.venv/bin/python -m scripts.stage_public_data
docker compose config --quiet
docker compose up -d --build --wait
curl -f http://127.0.0.1:8080/api/health
```

访问 [localhost:8080](http://127.0.0.1:8080/) 体验同源公开模式。数据权限、HTTPS 和维护方式见[部署指南](docs/DEPLOYMENT_GUIDE.md)。

## 架构与实验复现

![平台系统架构图](docs/figures/phase3a/fig01-architecture.png)

本地版由 React 工作台直连 FastAPI。公开版通过反向代理发布页面和同源 API，由网关限制计算并发和耗时，隔离科学计算进程。两种模式读取已核验的数据及模态配置。

Phase 3A 的科学基准为 **v0.5.1**。已保留 **264 条聚类配置、227 条有效结果、35 条谱聚类超时、2 条谱聚类簇数不足和 108 组全组织邻域比较**。v0.5.2 交互优化及 v1.0.0 发布整理与冻结实验分别记录。六张切片缺少经过核验的逐位点参考标签，重合及一致性指标用于描述分析结果之间的关系。[原始成果与校验](docs/experiments/phase3a/) · [论文素材](docs/PAPER_MATERIALS.md) · [图表索引](docs/PAPER_FIGURE_INDEX.md)

## 文档

[用户指南](docs/USER_GUIDE.md) · [高级分析](docs/ADVANCED_ANALYSIS.md) · [API 文档](docs/API.md) · [本地导入](docs/IMPORT_GUIDE.md) · [结果导出](docs/EXPORT_GUIDE.md) · [贡献说明](CONTRIBUTING.md)

## 引用与许可

请引用 [CITATION.cff](CITATION.cff) 指定的软件版本，并引用实际使用的原始研究和固定数据发布版本。感谢开放源数据及研究方法的作者。MIT 许可证适用于项目原创代码。数据、衍生图、字体与依赖分别适用其来源许可。[数据许可](docs/DATA_LICENSES.md) · [第三方声明](THIRD_PARTY_NOTICES.md)
