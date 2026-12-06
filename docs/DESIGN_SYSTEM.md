# 视觉与交互规范 · v0.1

**Minimal interface. Expressive science.**

以安静的浅色界面承载可追溯的科学图表。首页主标题为 “Explore biology in its spatial context.”。实测切片是首页主视觉，同一渲染器在工作台中承担交互任务。

## 参考与实现

开发时实际打开并阅读六个公开网站的页面结构。CELLxGENE 的产品入口和数据展示、CartoScope 的地图式探索说明、Linear 和 Vercel 的标题与导航层级、Mapbox Studio 的画布工具组织、Vitessce 的多模态组织方式分别用于设计参考。核查范围为公开落地页与可读取的交互介绍，未登录参考应用逐项体验其产品功能。品牌点阵、页面布局、CSS 和切片渲染均为本项目实现。[CELLxGENE](https://cellxgene.cziscience.com/) · [CartoScope](https://cartoscope.app/) · [Linear](https://linear.app/) · [Vercel](https://vercel.com/) · [Mapbox Studio](https://www.mapbox.com/mapbox-studio) · [Vitessce](https://vitessce.io/)

## 色彩职责

|层级|CSS tokens 与值|实际位置|
|---|---|---|
|浅色基底|bg #FFFFFF · surface #F7F7F8 · subtle #FAFAFA|全站背景、工作台边缘、导航面板|
|深色与文字|ink #101114 · heading #09090B · text #27272A · muted #66666F|首页与数据集预览外框、标题、正文与辅助文字|
|分隔|border #E4E4E7|细线分区与控件边缘|
|蓝色功能|blue #2563EB · deep #1D4ED8 · light #60A5FA · selected #DBEAFE|主操作、焦点、文本链接、当前导航和模态。light 为深色交互保留|
|紫色品牌|purple #7C3AED · purple-accent #8B5CF6 · purple-light #A78BFA · purple-subtle #EDE9FE|Logo 单点、首页版本标签。辅助色保留扩展，标签微调为浅底 #F5F1FB|
|科学色阶|Viridis，端点 #440154、#FDE725|仅编码每个分子特征的连续显示值|

深色局部预览采用 #131518 绘图区和 #1C1D21 标题栏。工作台使用浅色网格，避免深色面板压过画布。每张科学图自带数值端点与变换说明。选中位点使用白色及蓝色轮廓保留表达填色。未来分类图使用离散色板，须独立提供类别图例，跨算法比较需先建立标签匹配。

## 排版、品牌与布局

- 英文优先 Inter，再回退至系统无衬线字体。中文使用系统中文字体，如 Microsoft YaHei。首页英文关键词使用 Georgia 斜体。无需网络字体。数值启用等宽数字，特征与数值图例使用 Consolas 等等宽字体。
- 桌面首页标题约 58–88 px，内页主标题约 42–70 px，区段标题约 26–34 px，工作台标题约 25–37 px。说明正文 14–17 px；标签、图例和检查器采用 10–13 px 以保留画布空间。
- Logo 以一簇非规则排列的黑点表现组织位点，单个紫点标识品牌。导航与 favicon 共用 `public/mark.svg`。品牌点阵与数据绘图分别实现。
- 页面采用统一的响应式水平边距，内容宽度最多 1600 px。主要间距取 8、16、24、32 px 附近的级别，依控件密度微调。区段使用细线与留白。预览边框半径 10 px，常规控件 4–6 px。
- 桌面顶部导航高 72 px。首页左侧标题和操作，右侧可交互切片预览。数据集页将出处与图像并列。方法页采用章节导航与单栏正文。
- 工作台依次为数据集栏、可折叠功能导航、主画布、右侧检查器。双视图保留独立特征与图例，共享相机和位点。没有有效项目仓库 URL 时隐藏 GitHub 入口。

## 交互与语言

按钮、焦点、导航和悬停反馈约 160 ms，工作台列宽过渡 220 ms。点坐标始终来源于数据。绘制使用 Canvas 2D 与设备像素比，坐标索引与颜色通过缓存复用，悬停不遍历整个矩阵。滚轮围绕指针缩放，拖动平移，复位恢复全切片。遵守 prefers-reduced-motion。

轻量 React Context 提供双语文本选择器。翻译与组件文案配对，数据集名、DOI、条形码和基因名保留原文。语言偏好使用 localStorage 的 spatialomics-language 字段，切换时保留当前工作台状态。

## 响应式

1440×900 与 1920×1080 优先，常见笔记本宽度压缩边距和侧栏。720 px 以下导航换行，首页与数据集改为单列，双图纵向排列；窄屏工作台默认收起检查器，检查器展开时覆盖画布边缘。移动端重点保证页面阅读与数据访问，精细位点比较优先使用桌面。

