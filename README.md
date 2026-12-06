# SpatialOmics Studio

**空间多组学数据分析与可视化平台 · v0.3 / Phase 2B.1**

Explore biology in its spatial context.

在三张实测组织切片中探索配对 RNA 与抗体表达。首页视频来自真实小鼠脾脏工作台操作；数据集页面可交互预览全部切片。内置轻量数据可随项目分发，安装前端依赖后即可在本机运行。

![英文首页](docs/screenshots/phase2a/01-home-en.png)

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
2. 右侧 **Inspector** 中切换 RNA 或 Protein，点开 **Feature** 输入基因或抗体名。可用 Enter 选择首个匹配、Esc 关闭。
3. 滚轮围绕指针缩放，拖动平移，使用画布下方的加减号和复位按钮调整视野。悬停读数，点击锁定位点的条形码、坐标及发布矩阵值 X。
4. **Point size** 和 **Point opacity** 实时调整散点显示。滑块和数值框双向同步，手动输入后按 Enter 或移开焦点。RNA 默认颜色表示 ln(1 + X)，蛋白质默认使用 X，可在 **Display transform** 更换。每个特征均有自己的数值范围。
5. **Multi-view** 并排显示两种模态。当前模态决定检查器编辑哪一个特征。双图联动视角、选中位点与点大小，并分别保留各自的表达图例。
6. 通过左右面板图标扩大画布。顶部语言按钮可切换中英文，当前视野与参数得以保留。浏览器会记住语言选择。
7. **Graph Lab** 自动更新 KNN，支持局部聚焦、全局连边抽样和两图邻域差异。点击位点查看出邻居，点击空白清除选择。
8. **Clustering** 和 **Compare** 进入后自动分析。调整聚类数和融合权重时，松开滑块、按 Enter 或移开数值框焦点即可更新。状态区显示旧结果与更新状态。Compare 可在统一色板和按位点重合匹配的色板之间切换。

![RNA 与蛋白质双视图](docs/screenshots/phase2a/08-thymus-dual.png)

[观看站点交互录屏](docs/screenshots/phase2a/site-walkthrough.webm) · [首页产品演示源视频](public/media/workspace-demo.webm)

## 数据与复现

|组织切片|配对位点|源 RNA / ADT|浏览 RNA / ADT|
|---|---:|---:|---:|
|Human Lymph Node|3,484|18,085 / 31|64 / 31|
|Mouse Spleen|2,568|32,285 / 21|64 / 21|
|Mouse Thymus|4,697|23,622 / 51|64 / 51|

切片按需从 `public/data/` 加载。要从原始发布文件重新生成，使用 Python 3.12、curl 和项目提供的固定依赖。建议先建立虚拟环境。

```powershell
python -m venv .venv
.\.venv\Scripts\python -m pip install -r requirements.txt
.\.venv\Scripts\python scripts/download_data.py
.\.venv\Scripts\python scripts/prepare_data.py
.\.venv\Scripts\python tests/verify_export.py
```

macOS 或 Linux 将解释器路径替换为 `.venv/bin/python`。网络仅用于安装依赖和重新下载原始数据。下载器读取两个 Zenodo 归档目录，只获取三套选定切片的 RNA/ADT 与 HLN 标签等相关文件。可传入 `hln`、`spleen` 或 `thymus` 单独下载。准备脚本校验 SHA-256、矩阵、条形码与坐标，独立校验脚本逐值比对导出结果。数据文件结构、选择规则和手工下载方法见 [数据说明](docs/DATASET.md)。

## 科学分析与测试

Graph Lab 构建精确 KNN。Difference View 报告两种图在同一位点的邻居交集、各自独有邻居与 Jaccard。Clustering 用完整 H5AD 生成 PCA 或固定权重融合表示，提供 K-means、谱聚类及与空间图按位点联动的 UMAP。Compare 报告预测之间的 ARI/NMI，簇匹配配色使用位点重合矩阵和匈牙利算法。Guided analysis 复用同一配置与结果。

```powershell
.\.venv\Scripts\python.exe -m unittest tests.test_analysis -v
.\.venv\Scripts\python.exe tests/check_analysis_api.py
npm.cmd run build
npm.cmd test
node --experimental-strip-types --test tests/cluster-alignment.mjs
node tests/analysis-browser.mjs --shots .qa/analysis-browser
node tests/interaction-browser.mjs
```

接口检查需要后端，浏览器检查需要 Vite。通用注册表驱动模态选择、特征搜索、任意数量模态的固定权重融合，以及 Compare 的视图选择。[扩展指南](docs/EXTENSIBILITY.md) · [算法说明](docs/ALGORITHMS.md) · [API 文档](docs/API.md) · [Phase 2B.1 验收报告](docs/PHASE2B1_REPORT.md)

### 技术栈

界面采用 React 19、TypeScript、Vite、Lucide 与原生 CSS。Canvas 2D 按真实坐标绘制散点，悬停通过坐标网格索引查询邻近位点。Python 使用 h5py、NumPy 读取 AnnData 的 HDF5 编码。

启动开发服务后，在第二个终端运行 `npm test`。Playwright Core 优先寻找本机 Chrome 或 Edge，可用环境变量 `BROWSER_PATH` 指定 Chromium 可执行文件。测试会更新 `docs/screenshots/phase2a/`。用 `STUDIO_URL` 可改测生产预览。

## 引用与许可

- 本项目原创代码采用 [MIT 许可证](LICENSE)。第三方依赖遵循各自许可。
- 数据由 Huang（2024）发布，原始研究来自 Long 等人（2024）。小鼠切片由 Long（2023）发布。随项目提供的 JSON 选取部分 RNA 特征并按位点 ID 对齐，数据与衍生可视化依发布记录采用 CC BY 4.0。署名亦随静态构建分发。[PRAGA 发布记录](https://zenodo.org/records/14591305) · [SpatialGlue 发布记录](https://zenodo.org/records/10362607) · [原始研究](https://doi.org/10.1038/s41592-024-02316-4) · [数据许可](https://creativecommons.org/licenses/by/4.0/) · [衍生数据署名](public/data/ATTRIBUTION.txt)

## 已知限制与交付材料

X 为源发布矩阵数值，上游处理历史不完整。胸腺坐标通过位点 ID 和网格原点平移对齐。三个切片均缺少可用于评价的已验证参考标签。跨特征或模态的同色仅表示各自显示范围内的相对位置。本阶段完成探索性聚类、融合和预测结果一致性比较，正式评价及导出留至 Phase 3。

[项目规划](docs/PROJECT_PLAN.md) · [设计体系](docs/DESIGN_SYSTEM.md) · [Phase 2A 验收报告](docs/PHASE2A_REPORT.md) · [Phase 1 验收报告](docs/PHASE1_REPORT.md) · [实际运行截图](docs/screenshots/phase2a/) · [第三方声明](THIRD_PARTY_NOTICES.md)

