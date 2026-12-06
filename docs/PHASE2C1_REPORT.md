# Phase 2C.1 验收报告

**SpatialOmics Studio v0.4 · 2026-12-07**

## 已交付

- Datasets 支持网页选择或拖入 H5AD，声明组织、来源矩阵状态、模态、坐标和位点 ID。浏览器和 CLI 共用源矩阵校验、按 ID 配对、轻量浏览数据生成和注册流程。注册后自动进入工作台，本地目录独立展示。归档立即更新目录并保留源文件。
- 首次载入在画布中央显示数据集、阶段、实际耗时和可测量的传输进度。Graph Lab、预处理、聚类与 Compare 在画布标题中显示后端阶段及所请求参数。参数更新保留最近一次有效结果，采用原有参数合并与结果过渡机制，失败可重试。
- 英文采用本地 Inter Variable 5.2.8，简体中文采用本地 Noto Sans SC Variable 5.3.0。Chromium 确认工作台标题和辅助标题实际渲染了自定义 Noto Sans SC。两种字体采用 SIL OFL 1.1，由 Unicode 范围分片按需加载。
- 六张内置切片和本地导入使用统一静态组织卡片。预览为 640×360 PNG，使用全部实测位点、源坐标纵横比、标明的代表特征和工作台的 Viridis 色阶。卡片上移 4 px，图像缩放到 1.05 倍，箭头右移 3 px，过渡使用 250 ms ease-out。支持键盘、触屏、减少动态效果及浏览器原生懒加载。

## 参考和实现

在 Chrome 打开 CartoScope 公共首页及数据目录。首页正常响应，目录虽返回 HTTP 404 状态码，仍可看到组织卡片和筛选器。在一张胎脑卡片上实测预览图使用 600 ms 缩放过渡，悬停时放大约 1.10 倍，移开后回到原比例。所测卡片的外框、边框和阴影保持原状态，卡片内可见独立详情入口。本站参考其图片和信息分区，使用本项目规定的 250 ms 组合动效。当前附件仅含任务书。 [CartoScope 首页](https://cartoscope.app/) · [CartoScope 数据目录](https://main.cartoscope.app/datasets)

计算 POST 的结果格式保持兼容，添加可选任务 ID 与轮询。状态在线程安全的本地内存中记录，计算、导入验证和预览生成在线程中执行。可测量的进度包括实际传输字节和已计算的 KNN 行。算法库未提供可靠的内部百分比时，界面显示阶段、阶段计数和不定进度条。已入队的任务可以取消，已开始的任务可完成并进入缓存。

内置预览由 `python -m scripts.prepare_previews` 生成。前三张组织使用源 RNA 浏览面板的默认特征；三张脑切片分别展示对应 ATAC、H3K27ac 和 H3K4me3 的默认峰。本地导入使用第一种模态的默认浏览特征生成预览。源发布矩阵、原算法、聚类编号和首页演示视频沿用 v0.4。

## 实测结果

Windows，Chrome 158.0.8127.108，Node.js 26.9.0，Python 3.12.14。验收使用 Vite 生产预览与本地 FastAPI。

|检查|结果|
|---|---|
|TypeScript 与 Vite|生产构建通过|
|Python 单元测试|14 项通过，包括任务取消与真实进度快照、模态校验、图计算和融合边界|
|六张源数据核对|前三张切片校验浏览数值和坐标，脑切片校验条形码、源坐标和 MuData 索引；六张切片的真实分析接口回归通过|
|既有浏览器功能|导航、切片切换、绘图、图邻居与差异、聚类与 UMAP、融合、Compare、簇配色及中英文通过；全站动效回归通过|
|计算交互|保留旧结果和参数；快速更改以最新结果为准；计算失败保留图并可重试；纯视觉操作和减弱动效相关回归通过|
|首次载入与卡片|为真实 JSON 降低传输速率，Chrome 观察到字节百分比；所有预览正常加载，数据目录无表达 JSON 请求；悬停、恢复、键盘触发、触屏与减少动态效果通过|
|本地 H5AD|Chrome 使用公开人淋巴结 ADT 源文件真实上传，注册 3,484 个位点、31 个蛋白质特征；错误文件可恢复并重试；网页归档通过|
|本地导入接口|隔离后端以合成文件测试未知组学、跨站令牌、坐标错配、失败清理、配对导入、全新进程重启恢复及归档；合成数据仅用于验证导入协议|

## 实际运行材料

- [新版数据目录](screenshots/phase2c1/01-datasets.png) · [卡片悬停截图](screenshots/phase2c1/02-dataset-hover.png) · [悬停录屏](screenshots/phase2c1/dataset-card-hover.webm)
- [中文工作台](screenshots/phase2c1/03-chinese-workspace.png) · [首次数据加载](screenshots/phase2c1/04-first-load.png) · [科学计算更新](screenshots/phase2c1/05-calculation-update.png)
- [导入表单](screenshots/phase2c1/06-import-form.png) · [导入后工作台](screenshots/phase2c1/07-import-workspace.png) · [本地目录与注册状态](screenshots/phase2c1/08-import-catalog.png) · [网页导入录屏](screenshots/phase2c1/browser-import.webm)

## 使用范围

导入面向单用户本机部署，每次最多 6 个文件、合计 512 MiB，允许单模态或位点可验证配对的多模态。未配对切片、不同空间分辨率与需要配准的数据需先在平台外完成对齐。导入管理为同源回环服务，归档后仍占用本地存储。任务快照随服务重启清除，已完成的数据登记保存在本机目录。QA 导入也已归档。

[启动与复现](../README.md) · [导入指南](IMPORT_GUIDE.md) · [API](API.md) · [设计规范](DESIGN_SYSTEM.md)
