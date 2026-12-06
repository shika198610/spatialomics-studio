# SpatialOmics Studio v0.1 · 第一阶段验收报告

**交付日期**　2026-12-06  
**状态**　本地可运行，P0、P1 已交付，待项目负责人验收。开发止于 Phase 1。

## 验收入口

在项目根目录执行 `npm ci`，再执行 `npm run dev -- --port 5173 --strictPort`。访问 [首页](http://127.0.0.1:5173/) 或 [工作台](http://127.0.0.1:5173/#/workspace)。自带衍生切片，首次浏览无需下载 H5AD。完整操作和重建步骤见 [中文 README](../README.md)。

## 功能核对

|范围|实际结果|
|---|---|
|Home|真实切片预览、模态切换、缩放、悬停、数据规模与工作台入口|
|Datasets|单切片目录、组织、模态、源维度与展示范围、出处、论文、许可和工作台入口|
|Workspace|自由探索、特征搜索、悬停与锁定位点、源数值、点半径、线性/对数显示、滚轮与按钮缩放、拖动平移、复位|
|多视图|RNA 和蛋白质分别选择特征与显示变换，两图共享视野、位点及点大小，各自提供连续图例|
|界面|原创点阵 Logo、双语导航与提示、语言记忆、可折叠侧栏、窄屏布局、减少动态效果偏好|
|Methods|解释配对、坐标、表达、邻接图、融合原理、引导流程与参考资料|
|工程|本地 Git 初始化、MIT、锁定依赖、数据下载与准备、完整导出回验、静态生产构建、浏览器回归与实际截图|

**未实施的后续能力**包括预处理计算服务、PCA/UMAP、KNN 图、聚类、融合、结果比较与导出。工作台锁定相应模块，Methods 说明计划。Git 未配置公开远端。

## 数据接入结果

使用 PRAGA v2 发布的 HLN 人类淋巴结切片。源 RNA 矩阵为 3,484 × 18,085，ADT 矩阵为 3,484 × 31。两个条形码集合完全一致，重排后 3,484 对坐标精确相等。数据生成时验证全部非零项、索引、维度、缺失、重复标识和有限性。前端展示全部位点、64 个 RNA 特征和 31 个抗体特征。独立脚本重新读取两份 H5AD，330,980 个表达值逐项比对通过。重新生成 JSON 的 SHA-256 与首次生成一致。[数据审计与复现细节](DATASET.md)

源标签文件有 3,484 行，但缺少可核验的条形码映射。当前位点详情提供来源明确的测量，科学解释限于空间表达分布。数据衍生物随带 CC BY 4.0 归属说明。[数据发布记录](https://zenodo.org/records/14591305) · [署名文件](../public/data/ATTRIBUTION.txt)

## 运行环境与技术选择

Windows、Node.js 26.9.0、npm 11.19.1、React / React DOM 19.2.0、TypeScript 5.9.3、Vite 7.2.2、Lucide React 0.468.0。数据准备使用 Python 3.12.14、h5py 3.15.1、NumPy 2.3.5。浏览器验收使用 Playwright Core 1.56.1 驱动本机 Chrome 158.0.8127.108。

工程直接以当前目录作为前端工程根。3,484 点的单切片采用 Canvas 2D，轻量数据 1,150,420 字节。采用原生 CSS、React 状态和 Context 实现视觉与双语界面。解析及验证保留在 Python 脚本，当前阶段无需 FastAPI、数据库、Scanpy 或第二套图表库。

## 构建与实际测试

|验证|证据与结果|
|---|---|
|首次安装|在独立空目录复制工程输入，按根目录锁文件执行 npm ci 并重新构建，通过|
|生产构建|`npm run build` 完成 TypeScript 严格检查与 Vite 打包，生成 dist/，JS 约 228.46 kB，gzip 约 73.93 kB|
|数据回验|`tests/verify_export.py` 按源条形码和特征 ID 重建 CSR 行，全部坐标及导出值一致|
|导航与载入|在开发服务和生产预览中进入四个页面；切片载入并绘制；模拟空切片后出现错误提示，重试恢复|
|特征与数值|搜索无命中、Esc 关闭、选择 CD74 RNA / CD163 抗体；对已知条形码的悬停、点击与面板读数进行断言|
|画布|实际执行滚轮缩放、拖动平移、复位、键盘调整点大小、切换显示变换、双视图与联动缩放|
|面板与语言|切换左右面板，切换中文后保留特征、点大小和位点；刷新后语言选择仍有效|
|响应式|1440×900 桌面实拍；1920×1080、1366×768、390×844 检查四页横向溢出，均通过|
|浏览器错误|正常导航及交互过程未捕获 console.error 或 pageerror|
|视觉检查|检查四个主要页面及双图、中文和蛋白质画布。蛋白质增加线性显示选择；各视图图例明确变换与端点|

测试脚本为 [browser.mjs](../tests/browser.mjs)。在启动的本地服务旁运行 `npm test` 可重复执行。使用 `STUDIO_URL` 可指定生产预览地址。录屏为可选路径，需 Playwright 的 FFmpeg 组件；设置 `STUDIO_RECORD=1` 后运行同一测试即可录制。

验收时沙箱限制 Vite 依赖预扫描读取上级目录，在授权的本机回环服务上完成开发版检查。录屏组件在全局解包时出现文件忙，改用项目临时目录中单独解压的官方编码器完成录制。开发监听已排除原始数据、Python 依赖、截图和验收临时目录，以避免占用编码器文件。

## 真实截图与录屏

截图由 Playwright 从实际运行的页面保存。首屏及工作台为 1440×900，完整页面截图按内容高度扩展。

|画面|文件|
|---|---|
|英文首页首屏|[01-home-en.png](screenshots/01-home-en.png)|
|首页全页|[02-home-full.png](screenshots/02-home-full.png)|
|数据集页|[03-datasets.png](screenshots/03-datasets.png)|
|默认工作台|[04-workspace.png](screenshots/04-workspace.png)|
|RNA / CD74|[05-rna.png](screenshots/05-rna.png)|
|蛋白质 / CD163|[06-protein.png](screenshots/06-protein.png)|
|联动双视图|[07-multiview.png](screenshots/07-multiview.png)|
|中文工作台|[08-workspace-zh.png](screenshots/08-workspace-zh.png)|
|方法全页|[09-methods.png](screenshots/09-methods.png)|
|实际交互录屏，12.24 秒，1440×900，25 fps|[exploration.webm](screenshots/exploration.webm)|

## 限制、风险与下一阶段决策

- **科学解释**。上游 X 的处理历史不完整，尤其需要核实抗体是否已经归一化。界面保留发布数值，并单独标记显示变换。坐标以源网格表示，尚无微米标定。缺少参考标签映射时，外部评估须等待上游证据。
- **规模与性能**。静态面板适合本切片；多切片、全基因或高分辨率数据需要按需加载与分块。浏览器已验证这些交互可用，未测量持续帧率、峰值内存或高分辨率极限。
- **兼容性**。已实测 Windows Chrome；手机尺寸为桌面 Chromium 模拟，Safari、Firefox、真实移动设备和多点触控未专项验证。刷新后保留语言，当前探索会话保存在内存。
- **下一阶段**。可复用现有条形码、数据服务边界、画布与视图状态，将 Python 分析结果按数据集版本和位点 ID 接入。建议先确认全特征预处理方案、ADT 数值语义及可用标签，再开展图、聚类和融合。需要负责人确认 v0.1 的单切片覆盖、64 基因浏览面板和界面体验，并批准进入 v0.2。

## 关键文件

|职责|路径|
|---|---|
|启动与路由|[src/main.tsx](../src/main.tsx)|
|数据契约|[src/data.ts](../src/data.ts)|
|画布与科学图例|[src/Plot.tsx](../src/Plot.tsx)|
|工作台状态与检查器|[src/Workspace.tsx](../src/Workspace.tsx)|
|公共页面|[src/Pages.tsx](../src/Pages.tsx)|
|样式与品牌|[src/style.css](../src/style.css) · [mark.svg](../public/mark.svg)|
|数据流水线|[download_data.py](../scripts/download_data.py) · [prepare_data.py](../scripts/prepare_data.py) · [verify_export.py](../tests/verify_export.py)|
|规划与设计基准|[PROJECT_PLAN.md](PROJECT_PLAN.md) · [DESIGN_SYSTEM.md](DESIGN_SYSTEM.md)|

