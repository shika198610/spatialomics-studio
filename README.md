# SpatialOmics Studio

**空间多组学数据分析与可视化平台 · v0.1 / Phase 1**

Explore biology in its spatial context.

在同一张人类淋巴结切片上，按条形码查看 RNA 和抗体表达。首页预览和工作台使用相同的实测数据与 Canvas 渲染器。内置轻量数据可随项目分发，安装前端依赖后即可在本机运行。

![英文首页](docs/screenshots/01-home-en.png)

## 快速运行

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

访问 [生产预览](http://127.0.0.1:4173/)。构建输出在 `dist/`。v0.1 使用静态文件和哈希路由，无需运行 Python 服务或数据库。

## 使用工作台

1. 在 **Datasets** 核对来源、组织、源矩阵维度与浏览范围，点击 **Open in workspace**。
2. 右侧 **Inspector** 中切换 RNA 或 Protein，点开 **Feature** 输入基因或抗体名。可用 Enter 选择首个匹配、Esc 关闭。
3. 滚轮围绕指针缩放，拖动平移，使用画布下方的加减号和复位按钮调整视野。悬停读数，点击锁定位点的条形码、坐标及发布矩阵值 X。
4. **Point size** 只改变显示半径。RNA 默认颜色表示 ln(1 + X)，蛋白质默认使用 X，可在 **Display transform** 更换。每个特征均有自己的数值范围。
5. **Multi-view** 并排显示两种模态。当前模态决定检查器编辑哪一个特征。双图联动视角、选中位点与点大小，并分别保留各自的表达图例。
6. 通过左右面板图标扩大画布。顶部语言按钮可切换中英文，当前视野与参数得以保留。浏览器会记住语言选择。
7. **Methods** 说明图例、方法与引导流程。Graph Lab、Clustering 和分析结果比较处于规划阶段。

![RNA 与蛋白质双视图](docs/screenshots/07-multiview.png)

[观看 12 秒实际交互录屏](docs/screenshots/exploration.webm)

## 数据与复现

|项目|源文件|浏览器|
|---|---:|---:|
|配对位点|3,484|3,484|
|RNA 特征|18,085|64|
|抗体特征|31|31|

默认启动读取 `public/data/hln.json`。要从原始发布文件重新生成，使用 Python 3.12、curl 和项目提供的固定依赖。建议先建立虚拟环境。

```powershell
python -m venv .venv
.\.venv\Scripts\python -m pip install -r requirements.txt
.\.venv\Scripts\python scripts/download_data.py
.\.venv\Scripts\python scripts/prepare_data.py
.\.venv\Scripts\python tests/verify_export.py
```

macOS 或 Linux 将解释器路径替换为 `.venv/bin/python`。网络仅用于安装依赖和重新下载原始数据。下载器读取 Zenodo 归档目录，取出 HLN 成员及来源说明。准备脚本校验 SHA-256、矩阵、条形码与坐标，独立校验脚本逐值比对导出结果。数据文件结构、选择规则和手工下载方法见 [数据说明](docs/DATASET.md)。

## 技术与测试

界面采用 React 19、TypeScript、Vite、Lucide 与原生 CSS。Canvas 2D 按真实坐标绘制散点，悬停通过坐标网格索引查询邻近位点。Python 使用 h5py、NumPy 读取 AnnData 的 HDF5 编码。

启动开发服务后，在第二个终端运行 `npm test`。Playwright Core 优先寻找本机 Chrome 或 Edge，可用环境变量 `BROWSER_PATH` 指定 Chromium 可执行文件。测试会更新 `docs/screenshots/`。用 `STUDIO_URL` 可改测生产预览。

## 引用与许可

- 本项目原创代码采用 [MIT 许可证](LICENSE)。第三方依赖遵循各自许可。
- 数据由 Huang（2024）发布，原始研究来自 Long 等人（2024）。随项目提供的 JSON 选取部分 RNA 特征并按条形码对齐，数据衍生物依发布记录采用 CC BY 4.0。署名亦随静态构建分发。[PRAGA 发布记录](https://zenodo.org/records/14591305) · [原始研究](https://doi.org/10.1038/s41592-024-02316-4) · [数据许可](https://creativecommons.org/licenses/by/4.0/) · [衍生数据署名](public/data/ATTRIBUTION.txt)

## 已知限制与交付材料

当前展示一个切片。坐标为源文件网格单位，X 为源矩阵数值，上游处理历史不完整。标签文件缺少可核验的条形码对应关系。跨特征或模态的同色仅表示各自显示范围内的相对位置。当前阶段未计算聚类、融合或评价指标。

[项目规划](docs/PROJECT_PLAN.md) · [设计体系](docs/DESIGN_SYSTEM.md) · [阶段验收报告](docs/PHASE1_REPORT.md) · [实际运行截图](docs/screenshots/)

