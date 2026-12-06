# 视觉与交互规范 · v0.3

**Minimal interface. Expressive science.**

以安静的浅色界面承载可追溯的科学图表。首页主标题为 “Explore biology in its spatial context.”。真实工作台录制的小鼠脾脏表达视频是首页主视觉。数据目录与工作台共用交互渲染器。

## 参考与实现

开发时实际打开并阅读六个公开网站的页面结构。CELLxGENE 的产品入口和数据展示、CartoScope 的地图式探索说明、Linear 和 Vercel 的标题与导航层级、Mapbox Studio 的画布工具组织、Vitessce 的多模态组织方式分别用于设计参考。核查范围为公开落地页与可读取的交互介绍，未登录参考应用逐项体验其产品功能。品牌点阵、页面布局、CSS 和切片渲染均为本项目实现。[CELLxGENE](https://cellxgene.cziscience.com/) · [CartoScope](https://cartoscope.app/) · [Linear](https://linear.app/) · [Vercel](https://vercel.com/) · [Mapbox Studio](https://www.mapbox.com/mapbox-studio) · [Vitessce](https://vitessce.io/)

## 色彩职责

|层级|CSS tokens 与值|实际位置|
|---|---|---|
|浅色基底|bg #FFFFFF · surface #F7F7F8 · subtle #FAFAFA|全站背景、工作台边缘、导航面板|
|深色与文字|ink #101114 · heading #09090B · text #27272A · muted #66666F|首页视频外框与数据集预览、标题、正文与辅助文字|
|分隔|border #E4E4E7|细线分区与控件边缘|
|蓝色功能|blue #2563EB · deep #1D4ED8 · light #60A5FA · selected #DBEAFE|主操作、焦点、文本链接、当前导航和模态。light 为深色交互保留|
|紫色品牌|purple #7C3AED · purple-accent #8B5CF6 · purple-light #A78BFA · purple-subtle #EDE9FE|Logo 单点、首页版本标签。辅助色保留扩展，标签微调为浅底 #F5F1FB|
|科学色阶|Viridis，端点 #440154、#FDE725|仅编码每个分子特征的连续显示值|

深色局部预览采用 #131518 绘图区和 #1C1D21 标题栏。工作台使用浅色网格，避免深色面板压过画布。连续表达图标注数值端点与变换。选中位点使用白色及蓝色轮廓保留表达填色。聚类图采用独立离散色板及类别图例。跨算法解释簇的对应关系须先进行标签匹配。

## 排版、品牌与布局

- 英文优先 Inter，再回退至系统无衬线字体。中文使用系统中文字体，如 Microsoft YaHei。首页英文关键词使用 Georgia 斜体。无需网络字体。数值启用等宽数字，特征与数值图例使用 Consolas 等等宽字体。
- 桌面首页标题约 58–88 px，内页主标题约 42–70 px，区段标题约 26–34 px，工作台标题约 25–37 px。说明正文 14–17 px；标签、图例和检查器采用 10–13 px 以保留画布空间。
- Logo 以一簇非规则排列的黑点表现组织位点，单个紫点标识品牌。导航与 favicon 共用 `public/mark.svg`。品牌点阵与数据绘图分别实现。
- 页面采用统一的响应式水平边距，内容宽度最多 1600 px。主要间距取 8、16、24、32 px 附近的级别，依控件密度微调。区段使用细线与留白。预览边框半径 10 px，常规控件 4–6 px。
- 桌面顶部导航高 72 px。首页左侧标题和操作，右侧为固定 16:9 的原生演示视频及小型播放按钮。数据集页按切片组织预览、来源及工作台入口，桌面三列，按屏宽收至两列和单列。方法页采用章节导航与单栏正文。
- 工作台依次为数据集栏、可折叠功能导航、主画布、右侧检查器。双视图保留独立特征与图例，共享相机和位点。没有有效项目仓库 URL 时隐藏 GitHub 入口。

## 交互与语言

工作台点坐标始终来源于数据。绘制使用 Canvas 2D 与设备像素比，坐标索引与颜色通过缓存复用，悬停不遍历整个矩阵。滚轮围绕指针缩放，拖动平移，复位恢复全切片。

轻量 React Context 提供双语文本选择器。翻译与组件文案配对，数据集名、DOI、条形码和基因名保留原文。语言偏好使用 localStorage 的 spatialomics-language 字段，切换时保留当前工作台状态。

## 响应式

1440×900 与 1920×1080 优先，常见笔记本宽度压缩边距和侧栏。720 px 以下导航换行，首页与数据集改为单列，双图纵向排列；窄屏工作台默认收起检查器，检查器展开时覆盖画布边缘。移动端重点保证页面阅读与数据访问，精细位点比较优先使用桌面。


## Motion Design · Phase 2A.1

|设计变量|值|用途|
|---|---|---|
|Fast · `--motion-fast`|120 ms|悬停、按压、颜色与浮层透明度|
|Normal · `--motion-normal`|180 ms|箭头、菜单和提示浮层位移、切片及模态淡入|
|Layout · `--motion-layout`|250 ms|导航与分段指示器滑动、路由进入、侧栏布局|
|Reveal · `--motion-reveal`|430 ms|保留首页一次性入场，错峰 35 ms、上限 105 ms|
|Ease-out · `--ease-out`|`cubic-bezier(0.22, 1, 0.36, 1)`|指示线、淡入、菜单及控制反馈|
|Ease-in-out · `--ease-in-out`|`cubic-bezier(0.4, 0, 0.2, 1)`|侧栏宽度变化|

- 顶部导航和分段控件的指示器在实际选中项之间滑动，语言与窗口尺寸改变时重新测量。页面内容在路由更新后立即可操作，以 5 px 位移和短淡入提示进入。
- 导航、主要按钮、数据入口及图标统一提供悬停、按压与键盘焦点反馈。主要按钮悬停轻提 1 px，按压缩至 97.5%；功能焦点继续使用蓝色轮廓。
- 数据集与模态切换采用透明度过渡，保持测量坐标及视图映射。桌面左右侧栏使用连续网格列宽过渡，窄屏使用覆盖面板。收起的检查器立即退出焦点顺序。
- 特征菜单与位点提示以透明度和 4 px 位移开合。关闭中的交互菜单立即禁用点击和键盘。原生下拉框在支持可自定义选择器的浏览器中加入开合过渡，其他浏览器使用原生菜单。
- 在 `prefers-reduced-motion` 下即时更新状态，保留颜色和焦点反馈。动画按具体属性声明过渡。首页后续区块首次进入视口时淡入。
- 首页视频静音循环、离开视口或后台标签暂停。影片无法播放时展示其真实帧。减少动态效果设置下默认停留在封面，播放由访客主动开启。
- 参考 React Bits Strands 对指针变化的平滑响应，使用 React 状态和原生 CSS 独立实现微交互。[Strands 官方预览](https://www.reactbits.dev/animations/strands) · [第三方声明](../THIRD_PARTY_NOTICES.md)

## Phase 2B 科学分析视图

- 分析复用工作台左栏、浅色中央画布和可折叠检查器。Compare 在桌面三图并列，窄屏纵向排列。空间画布共享相机与位点选择；UMAP 使用独立坐标与相机。
- 局部图使用青色描绘邻边和邻居，蓝色轮廓表示用户选择。全局抽样的显示边数与完整图统计分别展示。
- 空间聚类、UMAP 和 Compare 默认共享按簇编号索引的 15 色离散色板。图例按编号升序显示，支持突出选中类别。散点默认半径为 2.1 CSS px，各图共享视觉点大小设置及默认 94% 不透明度。Compare 的簇匹配模式通过 `colorForCluster` 应用参考映射，簇标签与计数继续使用原结果。
- 前十色取自 Petroff 的色觉友好色序列（CC0），后五色在正常色觉与常见色觉缺陷模拟下按色差筛选。类别仍同时显示数字，支持通过图例高亮或位点提示识别。[色序列来源](https://github.com/mpetroff/accessible-color-cycles#final-results)
- 工作台的数值控件统一为滑块与可编辑数值。正编辑的字符串在 Enter 或失焦时校验，非法值显示原因并保留有效配置。点大小、透明度和边线即时重绘。轻量 KNN 参数约 90 ms 防抖，聚类与融合等重操作在释放滑块后约 220 ms 防抖。运行状态显示实际等待时长，保留并标注旧结果及错误。数据集切换清理旧结果，语言切换保留分析状态。
- Graph Lab 的悬停轮廓、邻居状态、边伸展与离场分别采用约 140、210、245 ms 的缓出。Canvas 使用位点索引和真实边差异，从当前绘制状态过渡至最新目标。邻域差异分别用棕、青绿和紫色表示 A 独有、共同、B 独有，图例显示文字。`prefers-reduced-motion` 下直接显示目标状态。
- Compare 配色切换在图例和画布上约 180 ms 内完成，使用已有预测结果与位点 ID。参考选择、悬停预览、高亮与共享相机分别管理。簇匹配视图提供可展开的位点重合矩阵。
- Phase 2B.1 的工作台、导航、控件和邻域反馈参考了地图编辑与科学多视图工具的交互方式。[CartoScope](https://cartoscope.app/) · [Linear](https://linear.app/) · [Mapbox Studio](https://www.mapbox.com/mapbox-studio) · [Vitessce](https://vitessce.io/) · [React Bits](https://www.reactbits.dev/) · [Cytoscape.js](https://js.cytoscape.org/)
