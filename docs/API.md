# v0.3 · 本地科学计算 API

## 启动

在仓库根目录安装 `backend/requirements.txt`，并使用 Python 3.12 启动：

```sh
python -m uvicorn backend.main:app --host 127.0.0.1 --port 8000
```

Vite 开发、生产预览将 `/api` 转发到 `http://127.0.0.1:8000`。启动 Vite 时可设置 `STUDIO_API_TARGET`。若使用其他静态宿主，也须配置同源 `/api` 转发。本阶段按本机使用设计。FastAPI 交互文档见 [本地 OpenAPI UI](http://127.0.0.1:8000/docs)。

## 接口

|方法及路径|输入字段（均为 JSON）|主要输出|
|---|---|---|
|GET /api/health|无|status、version|
|GET /api/datasets|无|已注册数据集、位点数、源和浏览维度、每个模态的适配与文件状态|
|GET /api/datasets/{id}/metadata|路径 ID|来源 DOI、两模态 SHA-256、参考标签状态、范围与维度|
|POST /api/preprocess|dataset|PCA 维度、原始/保留特征、方法、解释方差、源文件字段审计|
|POST /api/graph|dataset、modality、k、weights|每个位置的邻居和距离、无向显示边、统计|
|POST /api/embedding|dataset、modality、seed、weights|同序二维 UMAP 坐标与参数|
|POST /api/clustering|dataset、modality、algorithm、clusters、seed、k、weights|标签、簇大小、图警告、同序 UMAP 及运行时|
|POST /api/compare|dataset、views、algorithm、clusters、seed、k、weights|选定视图的标签、统计及成对预测一致性|

`dataset` 必填，当前注册 `hln`、`spleen`、`thymus`。可用模态来自当前注册信息。聚类及嵌入默认使用第一个模态，图默认使用独立的 `Spatial`。`Fusion` 通过 `weights` 指定模态 ID 到非负有限权重的映射，服务按正的总和做归一化。省略映射时等权；指定映射时未列出的模态为零。非融合分析省略权重。

Compare 的 `views` 按给定顺序返回不同结果。省略时，多模态数据取前两种模态及 Fusion；单模态数据只列出自身。K 默认 6，范围 3–30；聚类数默认 6，范围 2–15。算法 `kmeans`（默认）或 `spectral`。seed 默认 42，范围 0–2,147,483,647。K-means 忽略 K。

```powershell
Invoke-RestMethod http://127.0.0.1:8000/api/clustering -Method Post -ContentType application/json -Body '{"dataset":"spleen","modality":"Fusion","algorithm":"kmeans","clusters":6,"seed":42,"weights":{"RNA":7,"Protein":3}}'
```

分析响应含配置、`positions`、数据摘要、`engine_revision` 源文件摘要、科学库版本、`compute_ms` 和 `request_ms`。`compute_ms` 是首次生成该缓存响应的时间。`request_ms` 包含本次排队、计算或缓存读取时间。响应 `cached` 表示完整请求缓存命中。高维全量表达留在服务端。

所有矩阵行、嵌入、标签、邻接表按 `positions` 对齐，邻居和边使用对应数组的零基索引。聚类标签为从 0 开始的本地编号，界面从 Cluster 1 起显示。图统计分别报告有向与无向边数；显示抽样用 `display_edges`。全量无向边可由完整有向邻居取并集还原。

## 错误及并发

未知数据集返回 404，参与模态缺少 H5AD 返回 503。输入不符返回 Pydantic 422 明细，科学验证或算法失败返回 `detail.code` 和 `detail.message`（422）。新增错误包括 `unsupported_modality`、`unsupported_processing`、`unknown_modality`、`invalid_weights`、`position_mismatch` 和 `invalid_views`。服务不可用时，静态表达探索保持可用。

浏览器阻止同一表单并发提交，通过位点 ID 验证拒绝不匹配结果。切换数据集时撤销浏览器等待。服务端可能完成已经开始的本地计算并将结果缓存。首次 UMAP 可能超过普通请求的数秒响应时间，界面报告当前等待时长。

