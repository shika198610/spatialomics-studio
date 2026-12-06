# SpatialOmics Studio v0.2 · Phase 2A 验收报告

**交付日期**　2026-12-06  
**回退点**　本地 Git 标签 `v0.1.0`，提交 `d44bf63`  
**验收入口**　[开发服务](http://127.0.0.1:5173/) · [生产预览](http://127.0.0.1:4174/)  
**当前范围**　Phase 2A 已交付，Phase 2B 等待负责人验收。

## 交付内容

首页沿用左侧产品介绍与操作、右侧产品展示的布局，右侧播放从实际工作台录制的小鼠脾脏 Cd74 空间表达。导航、品牌、功能蓝、紫色点缀与独立科学色阶延续 v0.1。首页下面三条目录分别链接对应的组织数据卡。数据页使用实测切片预览，每个卡片提供源矩阵规模、浏览覆盖、来源、论文和许可，以及独立的工作台链接。

工作台通过上方数据集菜单切换切片，并支持 `#/workspace/hln`、`#/workspace/spleen`、`#/workspace/thymus` 深链接。切换后重新载入默认图层和相机，清除原位点选择，保留语言、点大小、侧栏与单/双视图布局。单图、双图、悬停、搜索和缩放平移共用原有渲染器。Methods 补充三套数据以及胸腺坐标对齐方法。

## 首页视频与动效

|文件|用途|规格|
|---|---|---|
|[workspace-demo.webm](../public/media/workspace-demo.webm)|首页播放器的内容|9.48 秒，WebM VP8，1920×1080，25 fps，无音轨，2,771,299 B|
|[workspace-poster.webp](../public/media/workspace-poster.webp)|自动播放拒绝、减少动态效果及媒体降级封面|由发布视频的真实帧提取，1280×720，139,750 B|
|[site-walkthrough.webm](screenshots/phase2a/site-walkthrough.webm)|单独的验收录屏|全站实际操作，约 12.5 秒，1440×900|

[录制脚本](../scripts/record_product.mjs) 以 Playwright 驱动浏览器进入 Mouse Spleen 工作台，展示整体表达、围绕实测位点平滑放大、选中位点、回到整体。FFmpeg 裁出原工作台的图层标题、画布和图例，然后压缩至 1080p。视频没有浏览器外壳、音乐、宣传字幕或模拟数据。可在已启动的站点上运行 `node scripts/record_product.mjs` 重新录制，需 Playwright 的 FFmpeg 支持及可执行的 FFmpeg（可用 `STUDIO_FFMPEG` 指定）。站点全流程录屏由 `STUDIO_RECORD=1` 时的浏览器检验脚本生成。

首页视频静音、循环、内联播放，提供键盘可访问的播放与暂停按钮。离开视口或后台标签时暂停，尊重减少动态效果设置。固定 16:9 框架预留媒体空间。

已用 Chrome 浏览 CartoScope 首页与 React Bits 的 Strands、Animated Content、Fade Content 官方预览，并阅读 TS/CSS 源码和参数。采用独立实现的原生入场动效，不引入 GSAP 或 WebGL。Animated Content 的短距位移、错峰和 Fade Content 的视口触发用于首页。Strands 的玻璃球与持续着色器循环会竞争科学预览的注意力，因此页面只保留实际演示的循环动态。工作台切片、搜索和模态反馈使用 165 ms 淡入。React Bits 仓库声明 MIT + Commons Clause，本站无其组件代码或资产分发。[第三方声明](../THIRD_PARTY_NOTICES.md) · [CartoScope](https://cartoscope.app/) · [React Bits](https://github.com/DavidHDev/react-bits)

## 数据与架构

|组织|来源|配对位点|源 RNA / ADT|前端 RNA / ADT|逐值校验|
|---|---|---:|---:|---:|---:|
|Human Lymph Node|PRAGA v2|3,484|18,085 / 31|64 / 31|330,980|
|Mouse Spleen|SpatialGlue v3，Spleen1，SPOTS|2,568|32,285 / 21|64 / 21|218,280|
|Mouse Thymus|SpatialGlue v3，Thymus1，Stereo-CITE-seq|4,697|23,622 / 51|64 / 51|540,155|

两套新增切片的模态 ID 集合相等。脾脏经条形码连接后坐标逐位点完全一致。胸腺采用 `obs/x,y`，由 bin ID、格距及坐标集合交叉核验。两个坐标原点相差 `(+2,−14)`，按 ID 配对并将蛋白质坐标平移到 RNA 坐标系后，4,697 对坐标全部一致。三套切片共 10,749 个位点、1,089,415 项前端测量值通过独立回验，重新生成的 SHA-256 一致，HLN 浏览文件与 v0.1 字节一致。[数据对齐及复现说明](DATASET.md) · [衍生数据署名](../public/data/ATTRIBUTION.txt)

[注册表](../src/datasets.ts) 保存双语名称、技术、来源、许可及状态，[数据事实表](../src/dataset-facts.json) 由源矩阵生成数值元数据。[数据加载器](../src/data.ts) 根据路由读取单切片，弃用过时的加载请求，缓存已验证数据，并检查位点数、特征覆盖和表达值。目录预览临近视口时才加载。工作台主体由切片 ID 重新初始化，独立的外层布局状态保留。源矩阵不纳入 Git。

## 验证结果

- Windows Node.js 26.9.0、npm 11.19.1。隔离目录的 `npm ci`、TypeScript 严格检查、Vite 7.2.2 生产构建均通过。运行时依赖保持原版本。
- Python 3.12.14、h5py 3.15.1、NumPy 2.3.5。从 Zenodo 下载四个新增 H5AD 成员，验证大小、摘要、矩阵结构、唯一 ID、有限值、坐标和表达值。重建与逐值核验均通过。
- Playwright Core 1.56.1 驱动 Chrome 158.0.8127.108。开发和生产站点完成原有核心操作回归，生产预览通过三套切片切换、RNA/蛋白质选择、位点详情、缩放平移、双图、语言、面板、空数据加载及错误恢复。通过正常循环、暂停、离屏、减少动态、模拟自动播放被拒及损坏媒体降级测试。未捕获页面异常或控制台错误。
- 1440×900 图像用于交付，在 1920×1080、1366×768、390×844 检查首屏、目录、工作台实际画面及页面横向溢出。移动端由 Chromium 模拟。未验证 Safari、Firefox、真实移动设备、触屏手势和持续帧率。

## 截图

|画面|路径|
|---|---|
|新首页首屏|[01-home-en.png](screenshots/phase2a/01-home-en.png)|
|完整首页|[02-home-full.png](screenshots/phase2a/02-home-full.png)|
|三切片目录|[03-datasets.png](screenshots/phase2a/03-datasets.png)|
|人类淋巴结工作台|[04-workspace.png](screenshots/phase2a/04-workspace.png)|
|小鼠脾脏工作台|[05-spleen.png](screenshots/phase2a/05-spleen.png)|
|小鼠胸腺工作台|[06-thymus.png](screenshots/phase2a/06-thymus.png)|
|脾脏双视图|[07-spleen-dual.png](screenshots/phase2a/07-spleen-dual.png)|
|胸腺双视图|[08-thymus-dual.png](screenshots/phase2a/08-thymus-dual.png)|
|方法页|[09-methods.png](screenshots/phase2a/09-methods.png)|

## 差异、限制与 Phase 2B

三套目标切片均已接入。可选 Strands 局部装饰经过预览与源码考察后未纳入。三套切片当前都保留 64 个 RNA 浏览特征，胸腺为 100 个源坐标单位间距的空间 bin，坐标物理单位未核实。发布 X 的上游处理历史不完整，参考标签仍缺少可靠的位点映射。

Phase 2B 可在现有切片注册表和空间视图上加独立的计算服务。开始前应确认各模态 X 的预处理语义、完整特征筛选规范与可用标签；用完整矩阵启动预处理、图构建、聚类及融合。仓库仅在本地操作，保留 Phase 1 截图及回退点。

