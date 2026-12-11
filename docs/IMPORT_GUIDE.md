# 本地 H5AD 导入 · v0.5.1

## 在浏览器导入

导入器内提供可下载的合成 RNA 教学文件。其 48 个示例位点及 12 个模拟特征只用于学习字段映射与校验。可运行 `.venv/Scripts/python.exe scripts/make_import_example.py` 再生成。使用 RNA、全量归一前计数、坐标路径 `obsm/spatial`，以及默认 AnnData 位点索引。

新导入的配对数据沿用同一套完整矩阵特征统计、ROI、历史与导出功能。图像和表格导出在浏览器本地执行。历史结果按已登记的源文件和位点版本验证。[高级分析](ADVANCED_ANALYSIS.md) · [导出指南](EXPORT_GUIDE.md)

启动本地前端和分析服务。在 **Datasets → Import dataset** 选择或拖入 H5AD，填写名称、物种、组织和技术。逐文件选择模态、确认源矩阵状态，并按需展开 **Coordinate and position fields** 指定坐标、轴顺序及位点 ID 字段。组学 ID 需唯一，组蛋白修饰需指定标记。

点击 **Validate and import**。传输报告实际字节进度，随后显示文件、坐标、预览及注册阶段。成功后自动打开工作台。在 **Datasets → Local imports** 查看静态预览、源矩阵和浏览维度、注册状态，或使用 **Archive local dataset** 注销。归档保留本地源文件并立即移出目录。重启服务后仍可查看成功注册、未归档的数据集。

使用本项目下载的人淋巴结源文件复现浏览器导入。选择 `data/raw/adata_ADT.h5ad`，指定 **Protein** 与 **Published ADT, normalization unknown**，坐标使用 `obsm/spatial`，轴顺序选择 **y, x**，留空位点 ID 字段以使用 AnnData 的索引。成功时显示 3,484 个位点、31 个蛋白质特征。也可在工作台核对位点值。浏览器验收脚本可用下文 README 中的命令运行。

网页导入只支持可按唯一 ID 和同一坐标系对齐的位点。不同分辨率、非配对文件和跨切片配准需要在平台外完成。浏览器把字节发往本机，所有管理请求均使用同源回环服务，写请求校验本地令牌。保持服务只监听回环地址。导入和注销仅适用于本地使用。

## 命令行导入

从项目根目录运行命令行工具。准备一份 H5AD 或同一切片的多份 H5AD，用 [示例 Manifest](examples/local-brain-manifest.json) 设置展示名称、模态、输入状态和坐标来源。`file` 相对于 Manifest 所在目录，也可提供绝对路径。

```powershell
.\.venv\Scripts\python.exe -m scripts.import_data add path\to\manifest.json
powershell -ExecutionPolicy Bypass -File scripts/start.ps1
```

命令行导入后重启后端，再刷新网页。在 **Datasets → Local imports** 中找到已注册的切片。

|`type`|`input_state`|数据前提|
|---|---|---|
|`rna`|`count_like_before_total_log`|完整计数型 `X`|
|`protein`|`adt_input_before_clr`|明确适合逐位点 CLR 的 ADT|
|`protein`|`published_adt_unknown_normalization`|要保留发布数值的 ADT|
|`atac`|`peak_counts_before_tfidf`|CSR 或 CSC 的稀疏峰计数|
|`histone`|`histone_peak_counts`|稀疏 CUT&Tag 峰计数，并指定 `mark` 为 `H3K27ac` 或 `H3K4me3`|

默认从 `obs` 的 AnnData 索引读取条形码，从 `obsm/spatial` 读取前两个坐标轴。也可为文件指定 `position_ids`，或用 `coordinates` 的 `kind: "columns"` 指定 `x` 和 `y` 两个数值字段。例如 `obs/x`、`obs/y`。导入后多模态按 ID 配对，必须拥有相同的位点集合和坐标。输入支持 31–15,000 位点，最多 6 个模态、单文件与合计均不超过 512 MiB，单矩阵最多存储 2,500 万项。

网页和命令行共用验证流程，检查 HDF5 结构、矩阵形状、值和索引，拒绝软链接、外部 HDF5 链接、外部存储、虚拟数据集和自定义压缩。验证或生成失败时删除暂存文件，源文件、副本和登记信息在成功后存放于 Git 忽略的 `data/raw/local/`。若本机进程异常终止，可在确认导入进程已退出后清理遗留的 `browser-upload-*` 或 `staging-*` 暂存目录。

若要注销，可将该条目移至同目录下的归档。重启后端并刷新浏览器后，目录将不再显示该条目。

```powershell
.\.venv\Scripts\python.exe -m scripts.import_data retire local-brain-example
```
