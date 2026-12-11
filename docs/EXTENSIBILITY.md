# 通用空间多组学扩展

## 已有约定

[src/dataset-registry.json](../src/dataset-registry.json) 是 React 和 FastAPI 共用的注册表，包含六张组织切片。实际可计算的适配器为 RNA、Protein、ATAC 和 Histone，后者由 `mark` 区分 H3K27ac 与 H3K4me3。每个数据集可以声明一个或多个模态，界面读取当前声明。

先从发布文件核查对应关系、坐标、许可与处理状态。现阶段每个用于分析的模态必须覆盖同一套可验证位点，并能在配置声明的坐标映射后与公共坐标精确一致。

## 添加兼容数据集

1. 在 `datasets` 写入稳定 ID、双语名称/组织、技术、发布 DOI、论文、许可、参考标签状态和 `browse_file`。ID 用于哈希路由及 API。
2. 为每个模态填入 `id`、适配器 `type`、相对 `data/raw/` 的 `matrix_file`、`matrix_key`、`position_ids`、发布文件 `sha256`、`input_state`、`preprocessing` 和 `coordinates`。模态 ID 在同一切片内唯一，`Spatial` 和 `Fusion` 为分析视图保留。可为不同来源的同类型模态指定独立标签 `name`。
3. 发布文件通过可选 `distribution` 声明 Zenodo 版本、文件名、大小和 MD5，下载器根据内容的 SHA-256 固定版本。使用 `scripts/prepare_data.py <id>` 调用通用浏览导出器，生成 `spots[i]=[id,x,y]`、分模态特征、维度、默认项与间距，并更新 `src/dataset-facts.json`。
4. H5MU 可通过 `group` 指定完整 AnnData 子组。`coordinates` 可指定模态矩阵、x/y 两列、带独立 ID 的两列或经过验证的 bin 坐标。脑切片使用 `indexed_columns`，通过 `coordinates.group` 选择根容器，按独立坐标表 ID 重排。任一模态的完整矩阵继续按位点 ID 对齐并逐点复核坐标。缺位、额外位点或坐标分歧均报错。
5. 运行质量核查和分析测试，保存来源摘要和实测浏览器证据。稀疏读入支持 CSR/CSC，旧低维稠密数据继续可用。私有 H5AD 通过命令行注册。[本地导入指南](IMPORT_GUIDE.md)

## 增加组学类型与适配器

在 `modality_types` 指定双语默认标签和 `display_scale`。注册表中的 `type` 可先用于描述实际拥有的数据。熟悉现有数据的浏览转换后可以显示表达层，分析请求对此类型返回 `unsupported_modality`，直到适配器加入。

后端在 [adapters.py](../backend/adapters.py) 注册 `ADAPTERS[type]`，实现以下接口：

|接口|输入|输出|
|---|---|---|
|`load(path, descriptor)`|已验摘要的文件路径和模态声明|含唯一位点 ID、源坐标、矩阵、规范名称、源特征 ID 与文件审计的 `LoadedModality`|
|`prepare(source, descriptor)`|已对齐的完整模态和明确预处理策略|含同序位点 ID、有限特征矩阵和处理记录的 `PreparedModality`|

H5AD/H5MU 可复用读取器、特征名称处理和坐标解析。适配器按可核实的发布状态选择处理，输出实际使用的特征 ID、降维方式、解释方差和参数。ATAC 为峰计数 TF-IDF/LSI，Histone 为标记计数深度归一与 SVD。未知组学或处理状态会返回明确错误。[处理方法](ALGORITHMS.md)

## 复用科学与界面层

图、聚类和 UMAP 处理标准特征表示。空间图只需要经过验证的公共坐标。融合 API 读入以模态 ID 为键的 `weights`，先将非负权重按比例归一为总和 1，再逐模态平衡并按平方根拼接。省略权重使用当前所有已声明模态的等权；显式映射中省略的 ID 相当于零。零权重块不读取或进入融合。全部为零、非有限或负权重、未知模态、参与模态零范数和位点不匹配会报错。参与模态只有一个时直接使用其尺度平衡后的表示。

前端从 `makeRegistry` 取切片可选模态和名称。Explorer 用活跃模态的特征字典搜索，双视图可在多于两层时选择对照模态。分析模式从同一列表生成可选图与聚类模态。权重编辑按列表动态生成，Compare 允许选择一至三种结果；各结果共享配置，可按需换入其他模态。新增兼容模态时，共用探索画布、曲线和交互，无需另做页面。

## 当前边界与验证

Phase 2D 的解释服务读取适配器输出的统一 CSR、`feature_ids`、`names` 和源位点 ID。新增模态应明确检测与发布数值语义，必要时扩展最低检测过滤。图一致性、分区重合、桑基图与 ROI 只依赖有序 ID 和真实图或标签，不依赖固定模态名。历史比较同时核对发布矩阵 SHA-256 与空间面板版本。

完整科学验证覆盖三套 RNA/Protein 及三套 RNA/ATAC 或 RNA/Histone 数据。本地 H5AD 导入复用了数据注册、位点校验、浏览导出和工作台路径。单/双模态边界、乱序和错配也有合成文件测试，三模态权重仍为合成矩阵验证。

当前只对具有可靠配对依据的统一位点集合运行融合。跨模态配准、插值、缺失数据补全、代谢组适配和真实三模态验证保留为后续工作。

