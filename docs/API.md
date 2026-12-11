# v0.5.1 · 本地科学计算 API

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
|GET /api/datasets/{id}/metadata|路径 ID|来源 DOI、各组学 SHA-256、参考标签状态、范围与维度|
|GET /api/local-datasets|无|已在本机导入的目录和浏览维度，供工作台使用|
|GET /api/local-datasets/{id}/slice|本地数据集 ID|本地轻量浏览 JSON，禁用响应缓存|
|GET /api/local-datasets/{id}/preview.png|本地数据集 ID|本地静态组织预览，禁用响应缓存|
|GET /api/import-options|无|可用适配器及状态、文件上限、本机写令牌|
|POST /api/local-imports|数据集字段和文件列表|201，暂存会话 ID|
|PUT /api/local-imports/{id}/files/{index}|原始 H5AD 字节|204，按声明大小接收文件|
|POST /api/local-imports/{id}/commit|无|202，后台验证和注册任务 ID|
|DELETE /api/local-imports/{id}|路径 ID|204，丢弃未提交且空闲的暂存会话|
|DELETE /api/local-datasets/{id}|数据集 ID|204，归档并注销本地数据集|
|GET /api/tasks/{id}|32 位小写十六进制 ID|任务快照，尚无记录时 204|
|DELETE /api/tasks/{id}|任务 ID|是否真的取消尚在队列的任务|
|POST /api/preprocess|dataset|PCA、LSI 或 SVD 维度、原始/保留特征、解释方差和源文件审计。ATAC 另含深度相关、成分索引和是否剔除第一成分|
|POST /api/graph|dataset、modality、k、weights|每个位置的邻居和距离、无向显示边、统计和实际使用的表示类型|
|POST /api/embedding|dataset、modality、seed、weights|同序二维 UMAP 坐标与参数|
|POST /api/clustering|dataset、modality、algorithm、clusters、seed、k、weights|标签、簇大小、图警告、同序 UMAP 及运行时|
|POST /api/compare|dataset、views、algorithm、clusters、seed、k、weights|选定视图的标签、统计及成对预测一致性|
|POST /api/features|dataset、modality、position_ids、labels、groups、cluster、limit、query|按位点对齐的分区特征统计|
|POST /api/region|dataset、modality、region、limit、query|经验证的 ROI 与其余位点特征统计|
|POST /api/feature|dataset、modality、column|完整发布矩阵中指定列的 X 与特征名称|
|POST /api/feature-search|dataset、modality、query、offset|该模态源矩阵的匹配特征，返回 total、offset、features（column、id、name）|

`dataset` 必填，内置 ID 为 `hln`、`spleen`、`thymus`、`brain-atac`、`brain-h3k27ac` 和 `brain-h3k4me3`。可用模态来自当前注册信息。聚类及嵌入默认使用第一个模态，图默认使用独立的 `Spatial`。`Fusion` 通过 `weights` 指定模态 ID 到非负有限权重的映射，服务按正的总和做归一化。省略映射时等权；指定映射时未列出的模态为零。非融合分析省略权重。

Compare 的 `views` 按给定顺序返回不同结果。省略时，多模态数据取前两种模态及 Fusion；单模态数据只列出自身。K 默认 6，范围 3–30；聚类数默认 6，范围 2–15。算法 `kmeans`（默认）或 `spectral`。seed 默认 42，范围 0–2,147,483,647。K-means 忽略 K。

```powershell
Invoke-RestMethod http://127.0.0.1:8000/api/clustering -Method Post -ContentType application/json -Body '{"dataset":"spleen","modality":"Fusion","algorithm":"kmeans","clusters":6,"seed":42,"weights":{"RNA":7,"Protein":3}}'
```

分析响应含配置、`positions`、数据摘要、`engine_revision` 源文件摘要、科学库版本、`compute_ms` 和 `request_ms`。`compute_ms` 是首次生成该缓存响应的时间。`request_ms` 包含本次排队、计算或缓存读取时间。响应 `cached` 表示完整请求缓存命中。高维全量表达留在服务端。

`features` 验证提交的 `position_ids` 与源顺序完全相同，并拒绝无效的标签。`region` 接受唯一的有效位点 ID。统计限制 `limit` 为 10、20 或 50，`query` 可按特征名或 ID 过滤。`feature.column` 是该模态发布矩阵的零基列号。所有三种接口返回有序的位点 ID，复用任务状态机制。响应 `dataset_info.spatial_version` 是轻量浏览面板的 SHA-256，用于历史结果恢复。邻域热图和分区比较复用有序图与标签并在浏览器计算。

`feature-search` 在完整源矩阵上按名称或 ID 做不区分大小写的查找，每页最多 30 条。完全匹配优先，各组内部保持源列顺序。可省略 `query` 和 `offset` 以浏览第一页。响应只包含目录条目、分页及请求耗时。选中特征后使用 `feature` 读取与位点对齐的单列。

所有矩阵行、嵌入、标签、邻接表按 `positions` 对齐，邻居和边使用对应数组的零基索引。聚类标签为从 0 开始的本地编号，界面从 Cluster 1 起显示。图统计分别报告有向与无向边数；显示抽样用 `display_edges`。全量无向边可由完整有向邻居取并集还原。

## 错误及并发

工作台使用独立的健康探测区分服务离线和探测超时。单项科学请求失败由该任务显示结果或错误，服务状态继续使用健康接口。切换纯显示视图时，已经对齐的图结果按数据集、模态、K 及权重复用。

未知数据集返回 404，参与模态缺少 H5AD 返回 503。输入不符返回 Pydantic 422 明细，科学验证或算法失败返回 `detail.code` 和 `detail.message`（422）。新增错误包括 `unsupported_modality`、`unsupported_processing`、`unknown_modality`、`invalid_weights`、`position_mismatch` 和 `invalid_views`。服务不可用时，静态表达探索保持可用。

浏览器通过位点 ID 验证拒绝不匹配结果。切换数据集或修改参数时撤销旧请求的等待，丢弃迟到响应并保留当前有效结果。服务端会继续已开始的计算并缓存有效结果。

## 实际任务状态

科学计算 POST 可带 `X-Studio-Task: <32 位小写十六进制 ID>`。POST 的响应仍为完整科学结果。客户端可以同时轮询任务接口。任务快照记录 `operation`、`status`、`stage`、`detail`、`completed`、`total`、`items`、`elapsed_ms`、`parameters`、`error`、`result`。计时从入队开始。缓存命中显示复用阶段。分阶段计数表示完成的阶段数。只有具备可数工作量时才附上 `items: [已完成, 总量]`，例如分块精确 KNN 的行数。PCA、LSI、聚类及 UMAP 的内部迭代期间显示不定进度。

状态为 `queued`、`running`、`completed`、`failed` 或 `cancelled`。仅尚未开始的任务可取消。计算在线程中运行，状态存于单进程内存，终态约保留十分钟，并受记录数限制。导入完成时 `result.dataset` 返回注册 ID。

## 本机上传协议

写接口需提供同源本地 `Origin` 与 `X-Studio-Local-Token`，并拒绝跨站浏览器请求。声明字段为 `name`、`species`、`tissue`、`assay` 和 `modalities`。各文件声明 `id`、`type`、`filename`、`size`、`input_state`，可选 `mark`、`position_ids`、`coordinates`。文件槽按声明顺序，从 0 开始。PUT 使用 `application/octet-stream` 和准确的 `Content-Length`。服务每次允许一个上传会话，最多 6 个文件且合计不超过 512 MiB。提交后端异步核验与登记，浏览器可轮询进度。归档保留本地文件。

