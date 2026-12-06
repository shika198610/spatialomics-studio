# SpatialOmics Studio

**空间多组学数据分析与可视化平台 · v0.4 / Phase 2C.1**

Explore biology in its spatial context.

在六张实测切片中探索配对 RNA、抗体表达、染色质可及性与组蛋白修饰。首页视频来自真实小鼠脾脏工作台操作。安装前端依赖即可浏览内置数据，下载完整发布矩阵后可执行科学计算。

![英文首页](docs/screenshots/phase2a/01-home-en.png)

![数据目录与真实组织预览](docs/screenshots/phase2c1/01-datasets.png)

## 快速运行

Windows 可在项目根目录使用联合启动脚本。需要 Node.js 22.12+、Python 3.12 和 curl：

```powershell
npm.cmd ci
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r backend/requirements.txt
.\.venv\Scripts\python.exe scripts/download_data.py
powershell -ExecutionPolicy Bypass -File scripts/start.ps1
```

原始数据已下载时可跳过下载步骤。访问 [工作台](http://127.0.0.1:5173/#/workspace)；后端提供 [健康检查](http://127.0.0.1:8000/api/health)。其他平台可先运行 `python -m uvicorn backend.main:app --host 127.0.0.1 --port 8000`，再另开终端启动 Vite。

### 单独启动前端

在包含 `package.json` 的项目根目录打开终端。使用 Node.js 22.12+ 和 npm。验收环境为 Windows、Node.js 26.9.0、npm 11.19.1。

```sh
npm ci
npm run dev -- --port 5173 --strictPort
```

访问 [本地首页](http://127.0.0.1:5173/) 或 [工作台](http://127.0.0.1:5173/#/workspace)。Windows PowerShell 如限制 npm 脚本执行，可将上述 `npm` 写为 `npm.cmd`。按 Ctrl+C 停止服务。

### 生产构建

```sh
npm run build
npm run preview -- --port 4173 --strictPort
```

访问 [生产预览](http://127.0.0.1:4173/)。构建输出在 `dist/`。表达探索可独立运行，分析模块通过 Vite 转发访问本地 FastAPI。

## 使用工作台

1. 在 **Datasets** 核对来源、组织、源矩阵维度与浏览范围，点击 **Open in workspace**。也可用工作台工具栏的下拉菜单切换切片。切换会复位视野、特征和位点选择，保留语言、面板、点大小与单/双图布局。
2. 右侧 **Inspector** 按当前切片列出组学。点开特征选择器，搜索基因、抗体或真实峰区间。可用 Enter 选择首个匹配、Esc 关闭。脑切片峰图显示发布矩阵的 X 值。
3. 滚轮围绕指针缩放，拖动平移，使用画布下方的加减号和复位按钮调整视野。悬停读数，点击锁定位点的条形码、坐标及发布矩阵值 X。
4. **Point size** 和 **Point opacity** 实时调整散点显示。滑块和数值框双向同步，手动输入后按 Enter 或移开焦点。RNA 默认颜色表示 ln(1 + X)，蛋白质默认使用 X，可在 **Display transform** 更换。每个特征均有自己的数值范围。
5. **Multi-view** 并排显示两种模态。当前模态决定检查器编辑哪一个特征。双图联动视角、选中位点与点大小，并分别保留各自的表达图例。
6. 通过左右面板图标扩大画布。顶部语言按钮可切换中英文，当前视野与参数得以保留。浏览器会记住语言选择。
7. **Graph Lab** 自动更新 KNN，支持局部聚焦、全局连边抽样和两图邻域差异。点击位点查看出邻居，点击空白清除选择。
8. **Clustering** 和 **Compare** 进入后自动分析。调整聚类数和融合权重时，松开滑块、按 Enter 或移开数值框焦点即可更新。画布保留上一份有效结果，标题区显示计算阶段、耗时和新旧参数。Compare 可在统一色板和按位点重合匹配的色板之间切换。
9. **Datasets → Import dataset** 支持从本机选择或拖入单模态或配对 H5AD。需同时运行本地分析服务。成功后自动进入工作台，可在 **Local imports** 查看和归档。文件保存在本机并在重启后恢复登记。命令行方式同样可用。[本地导入指南](docs/IMPORT_GUIDE.md)

![RNA 与蛋白质双视图](docs/screenshots/phase2a/08-thymus-dual.png)

[观看站点交互录屏](docs/screenshots/phase2a/site-walkthrough.webm) · [首页产品演示源视频](public/media/workspace-demo.webm)

## 数据与复现

|组织切片|配对位点|完整 RNA / 配对模态|浏览 RNA / 配对模态|
|---|---:|---:|---:|
|Human Lymph Node|3,484|18,085 / 31|64 / 31|
|Mouse Spleen|2,568|32,285 / 21|64 / 21|
|Mouse Thymus|4,697|23,622 / 51|64 / 51|
|Mouse Brain P22 — RNA + ATAC|9,215|22,803 / 70,152|48 / 48|
|Mouse Brain P22 — RNA + H3K27ac|9,370|23,342 / 49,615|48 / 48|
|Mouse Brain P22 — RNA + H3K4me3|9,548|22,683 / 46,285|48 / 48|

切片按需从 `public/data/` 加载。要从原始发布文件重新生成，使用 Python 3.12、curl 和项目提供的固定依赖。建议先建立虚拟环境。

```powershell
python -m venv .venv
.\.venv\Scripts\python -m pip install -r requirements.txt
.\.venv\Scripts\python scripts/download_data.py
.\.venv\Scripts\python scripts/prepare_data.py
.\.venv\Scripts\python tests/verify_export.py
.\.venv\Scripts\python -m scripts.prepare_previews
```

macOS 或 Linux 将解释器路径替换为 `.venv/bin/python`。下载器支持 `hln`、`spleen`、`thymus`、`brain-atac`、`brain-h3k27ac`、`brain-h3k4me3` 单独下载。脑切片固定到 mTopic v2 的三个 `raw.h5mu` 文件。准备脚本校验 SHA-256，并按条形码核对模态和坐标。可用本地命令行导入单模态或配对 H5AD。[数据说明](docs/DATASET.md) · [本地导入指南](docs/IMPORT_GUIDE.md)

## 科学分析与测试

Graph Lab 构建精确 KNN。Difference View 报告同一位点在两图中的邻域 Jaccard。RNA 和蛋白质仍使用 PCA，ATAC 使用稀疏 TF-IDF 与 LSI，组蛋白修饰使用深度归一化和稀疏 SVD。通用模块复用这些低维表示，支持固定权重融合、K-means、谱聚类、UMAP 和 Compare。

```powershell
.\.venv\Scripts\python.exe -m unittest discover -s tests -v
.\.venv\Scripts\python.exe tests/check_analysis_api.py
.\.venv\Scripts\python.exe -m tests.verify_brain_export
.\.venv\Scripts\python.exe tests/check_phase2c_api.py
.\.venv\Scripts\python.exe -m tests.check_local_import_api
npm.cmd run build
npm.cmd test
node --experimental-strip-types --test tests/cluster-alignment.mjs
node tests/analysis-browser.mjs --shots .qa/analysis-browser
node tests/interaction-browser.mjs
node tests/phase2c-browser.mjs
node tests/phase2c1-browser.mjs
```

接口检查需要后端，浏览器检查需要 Vite。通用注册表驱动模态选择、特征搜索、固定权重融合与 Compare。[扩展指南](docs/EXTENSIBILITY.md) · [算法说明](docs/ALGORITHMS.md) · [API 文档](docs/API.md) · [Phase 2C 验收报告](docs/PHASE2C_REPORT.md)

### 技术栈

界面采用 React 19、TypeScript、Vite、Lucide 与原生 CSS。本地字体为 Inter Variable 和 Noto Sans SC Variable。Canvas 2D 按真实坐标绘制散点，悬停通过坐标网格索引查询邻近位点。Python 使用 h5py、NumPy 读取 AnnData 的 HDF5 编码。[字体与交互规范](docs/DESIGN_SYSTEM.md)

启动开发服务后，在第二个终端运行 `npm test`。Playwright Core 优先寻找本机 Chrome 或 Edge，可用环境变量 `BROWSER_PATH` 指定 Chromium 可执行文件。测试会更新 `docs/screenshots/phase2a/`。用 `STUDIO_URL` 可改测生产预览。

## 引用与许可

- 本项目原创代码采用 [MIT 许可证](LICENSE)。第三方依赖遵循各自许可。
- 数据由 Huang（2024）发布，原始研究来自 Long 等人（2024）。小鼠切片由 Long（2023）发布。随项目提供的 JSON 选取部分 RNA 特征并按位点 ID 对齐，数据与衍生可视化依发布记录采用 CC BY 4.0。署名亦随静态构建分发。[PRAGA 发布记录](https://zenodo.org/records/14591305) · [SpatialGlue 发布记录](https://zenodo.org/records/10362607) · [原始研究](https://doi.org/10.1038/s41592-024-02316-4) · [数据许可](https://creativecommons.org/licenses/by/4.0/) · [衍生数据署名](public/data/ATTRIBUTION.txt)
- 三张脑切片使用 Rutkowski 等人随 mTopic 发布的 CC BY 4.0 MuData，原始实验为 Zhang 等人（2023）。[固定发布版本](https://zenodo.org/records/15471869) · [原始研究](https://www.nature.com/articles/s41586-023-05795-1) · [衍生数据署名](public/data/ATTRIBUTION.txt)

## 已知限制与交付材料

X 为源发布矩阵数值，上游处理历史和六张切片的逐位点参考标签均待进一步确认。脑切片、胸腺、脾脏与淋巴结各有独立位点集合。跨特征或模态的连续色阶应分别读取。正式评价及导出留至 Phase 3A。

[项目规划](docs/PROJECT_PLAN.md) · [设计体系](docs/DESIGN_SYSTEM.md) · [Phase 2C.1 验收报告](docs/PHASE2C1_REPORT.md) · [新版截图及录屏](docs/screenshots/phase2c1/) · [第三方声明](THIRD_PARTY_NOTICES.md)

