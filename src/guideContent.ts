type Translation=[string,string];
export type GuideModule="explore"|"graph"|"clustering"|"compare";
type Step={anchor:string;text:Translation;event?:string};
const step=(anchor:string,en:string,zh:string,event?:string):Step=>({anchor,text:[en,zh],event});
type Lesson={title:Translation;goal:Translation;href:string;steps:Step[]};
const workspace=(module:GuideModule)=>"#/workspace/hln?module="+module;

export const tour:Lesson={
  title:["Quick tour","快速入门"],
  goal:["Find the dataset, analysis, display and help controls.","找到数据、分析、显示及帮助控件。"],
  href:"#/workspace",
  steps:[
    step("dataset","Choose a tissue slice here. Changing the slice starts a new position selection.","在这里选择组织切片。切换切片后重新选择位点。"),
    step("modules","Explore expression, build graphs, cluster positions or compare results from this rail.","从左侧切换表达探索、图结构、聚类或结果比较。"),
    step("view","Change the chart from this selector. Search for a molecular feature in the inspector.","在这里切换图表。在检查器中搜索分子特征。"),
    step("canvas","Scroll to zoom, drag to pan, and click a spot for its value or neighborhood.","滚轮缩放，拖动平移，单击位点查看数值或邻域。"),
    step("inspector-toggle","Open the inspector for features, scientific parameters and selected-position statistics.","打开检查器调整特征、计算参数及查看选中位点统计。"),
    step("history","Open History to restore a compatible result. Use Export in a chart to save a figure.","通过历史恢复兼容结果。用图表上的导出按钮保存科研图。"),
    step("help","Module help explains the current controls. Open Tutorials for a complete task with real results.","模块帮助解释当前控件。任务教程会引导你操作真实数据。"),
  ],
};

export const lessons={
  expression:{
    title:["Explore spatial expression","探索空间表达"],
    goal:["Follow an actual feature from a paired slice to its value at a tissue position.","在配对切片中查找真实特征并读取位点数值。"],
    href:workspace("explore"),
    steps:[
      step("dataset","Choose a slice or keep the example. The color legend describes the current feature scale.","选择切片或保留示例。颜色图例标注当前特征的数值范围。"),
      step("expression-modality","Try the other measured modality in the inspector.","在检查器中切换到另一测量组学。","expression-modality"),
      step("expression-feature","Open the feature list, search a name, and pick a matching feature.","展开特征列表，搜索名称并选择一项。","expression-feature"),
      step("zoom","Zoom in or use the scroll wheel to see an individual spot.","点击放大或滚动鼠标，观察单个位点。","zoom"),
      step("canvas","Click a spot and read its measured value in the inspector.","点击一个位点并在检查器读取测量值。","spot"),
    ],
  },
  neighbors:{
    title:["Investigate KNN neighborhoods","分析 KNN 邻域"],
    goal:["Compare actual outgoing neighborhoods and move between tissue and topology.","比较真实出邻域，并在组织视图和网络拓扑之间切换。"],
    href:workspace("graph"),
    steps:[
      step("graph-type","Start with Spatial. It ranks positions by tissue distance; feature graphs use reduced molecular representations.","从 Spatial 开始，它按组织距离排序。特征图使用降维后的分子特征表示。"),
      step("graph-k","Change K and wait for the graph to finish. K is the number of outgoing neighbors.","更改 K 并等待图计算完成。K 是出邻居数量。","graph-k-ready"),
      step("canvas","Select a spot to show its actual local edges.","点击位点以显示其真实局部连边。","spot"),
      step("graph-type","Choose a different graph type and wait for its real neighborhood to load.","切换到另一图类型并等待真实邻域加载。","graph-type-ready"),
      step("view","Open Difference View and inspect graph A only, shared and graph B only neighbors.","打开邻域差异，查看 A 独有、共同及 B 独有邻居。","graph-difference"),
      step("view","Open the Agreement Map. Inspect Jaccard on the selected position and across the tissue.","打开一致性热图，查看当前位点及全切片的 Jaccard。","graph-agreement"),
      step("view","Open Network View and select a node. Topology and tissue share its ID.","打开网络拓扑图，再点击一个节点。拓扑与空间图按位点 ID 联动。","network-spot"),
    ],
  },
  fusion:{
    title:["Run a multi-omics clustering analysis","完成多组学聚类"],
    goal:["Start with K-means, adjust fusion weights and compare the results on the same slice.","从 K-means 开始，在同一切片调整融合权重并比较结果。"],
    href:workspace("clustering"),
    steps:[
      step("analysis-model","Start with a single measured modality and K-means. Inspect the spatial and UMAP views when ready.","先使用单模态和 K-means。分析完成后查看空间图和 UMAP。","cluster-ready"),
      step("clusters","Change the number of clusters and wait for the result. This is an analyst setting.","修改聚类数量并等待结果。簇数是分析参数。","cluster-count-ready"),
      step("analysis-model","Set Analysis modality to Fusion and wait for it to complete.","将分析模态改为 Fusion 并等待分析完成。","fusion-ready"),
      step("weights","Adjust one weight, or use the numeric input. View the finished partition. Weights set distance contributions.","调整某个权重或直接输入数值。查看完成的分区。权重设置距离贡献。","fusion-weights-ready"),
      step("modules","Open Compare and wait for the resulting partitions.","打开比较并等待展示实际分区。","compare-ready"),
    ],
  },
  interpretation:{
    title:["Interpret clusters with features","用分子特征解释聚类"],
    goal:["Read source-matrix ranking, means, detection and within-cluster variability.","从源矩阵查看特征排名、均值、检测比例及簇内变异。"],
    href:workspace("clustering"),
    steps:[
      step("canvas","Wait for a valid result, then choose a cluster by clicking a spot or the cluster legend.","等待有效结果，随后点击位点或图例选择聚类。","cluster-focus"),
      step("view","Open Feature Ranking. Mean differences describe clusters in this slice.","打开代表特征排序。均值差异描述当前切片中的簇。","clustering-ranking"),
      step("feature-picker","Use the full-source picker to choose a feature by name or ID.","使用完整源矩阵选择器，按名称或 ID 选择特征。","source-feature"),
      step("view","Open Feature Heatmap to compare cluster means on a common color scale.","打开特征热图，在同一色阶上比较各簇均值。","clustering-heatmap"),
      step("view","Open Feature Dot Plot. Dot area represents the fraction of detected spots.","打开特征气泡图。气泡面积表示检测到该特征的位点比例。","clustering-dot"),
      step("view","Open Box Plot or Violin Plot. The same feature appears on the spatial map.","打开箱线图或小提琴图，空间图会继续显示同一特征。","distribution-ready"),
    ],
  },
  region:{
    title:["Select and preserve a spatial region","选择并保存空间区域"],
    goal:["Draw a region on tissue, inspect its positions and preserve the exact identifiers.","在组织上框选区域，查看位点并保存真实标识。"],
    href:workspace("clustering"),
    steps:[
      step("roi-tools","On the spatial panel, select rectangle or lasso and drag to include positions.","在空间图选择矩形或套索，拖动纳入空间位点。","roi-selected"),
      step("roi-manager","Open Regions of interest. Review position count, proportion and cluster composition when available.","打开感兴趣区域。查看位点数量、比例及可用的聚类组成。"),
      step("roi-manager","If a feature is selected, inspect its regional statistics. Enter a name and save the ROI.","选择特征后可查看区域统计。输入区域名称并保存。","roi-saved"),
      step("roi-manager","Clear the active ROI and restore the saved region. The same IDs are selected.","清除当前选区并恢复已保存区域，将选中同一批位点。","roi-restored"),
      step("roi-manager","Use CSV or JSON next to the saved region.","使用已保存区域旁边的 CSV 或 JSON 导出。","export-ready"),
    ],
  },
  comparison:{
    title:["Compare analysis results","比较分析结果"],
    goal:["Use a reference partition to read shared positions and matched colors.","用参考分区阅读共享位点与匹配配色。"],
    href:workspace("compare"),
    steps:[
      step("palette","Use Shared Palette. Colors label cluster numbers, with numbering local to each partition.","切换到统一色板。颜色对应聚类编号，各分区独立编号。","palette-shared"),
      step("palette","Select Aligned Colors, then choose the reference partition. Matches maximize shared positions.","选用簇匹配配色，然后选择参考分区。匹配以共享位点数最大为目标。","palette-reference"),
      step("view","Open Overlap Heatmap and choose an available result pair.","打开重合热图，选择一对有效结果。","compare-overlap"),
      step("view","Open Sankey Diagram and select a link to highlight actual shared positions.","打开桑基图并选择连线，以高亮实际共享位点。","compare-linked"),
      step("view","Open Spatial Difference to locate assignment differences after matching.","打开空间差异图，定位匹配后的分组差异。","compare-difference"),
      step("view","Open Cluster Composition to compare proportions.","打开聚类组成，比较各分区的簇比例。","compare-composition"),
    ],
  },
  preserve:{
    title:["Restore and export a result","恢复并导出结果"],
    goal:["Restore a compatible result and export a paper figure and underlying data.","恢复兼容的结果，并导出论文图和对应数据。"],
    href:workspace("clustering"),
    steps:[
      step("history","After clustering completes, open Analysis history and give the result a name.","聚类完成后打开分析历史，并为结果命名。","history-named"),
      step("clusters","Change a calculation parameter and wait for the new result.","修改一个计算参数并等待新结果。","cluster-count-ready"),
      step("history","Reopen History and restore the earlier result. The data release and position IDs must match.","重新打开历史并恢复前一结果。数据版本和位点 ID 必须一致。","history-restored"),
      step("history","Open History and add the earlier partition to Compare.","打开历史并将先前分区加入比较。","history-compare"),
      step("figure-export","Open the chart export. Choose SVG, PNG or PDF and configure the legend and dimensions.","打开图表导出，选择 SVG、PNG 或 PDF，并设置图例和尺寸。","figure-exported"),
      step("data-export","Export the positions and labels as CSV.","将位点和聚类标签导出为 CSV。","csv-exported"),
      step("data-export","Export the JSON analysis configuration for the result.","导出该结果的 JSON 分析配置。","json-exported"),
    ],
  },
  import:{
    title:["Register an H5AD dataset","导入 H5AD 数据集"],
    goal:["Verify the coordinates and shared position IDs with the browser importer.","使用网页导入器验证坐标及配对位点 ID。"],
    href:"#/datasets",
    steps:[
      step("import","Open Import Dataset. Review the H5AD example and expected fields before choosing a file.","打开导入数据集，查看 H5AD 示例及字段要求，再选择文件。","import-opened"),
      step("import-files","Identify the modality, input state and coordinate key. For paired files, check the same position IDs.","指定组学、输入状态及坐标字段。配对文件需使用同一批位点 ID。"),
      step("import-files","Import a compatible example and wait for validation to complete.","导入兼容的示例文件并等待验证完成。","import-ready"),
      step("dataset","Open the registered slice. It can be unregistered from its Datasets entry.","打开新注册的切片。可从数据集页面注销。","local-dataset"),
    ],
  },
} satisfies Record<string,Lesson>;
export type LessonId=keyof typeof lessons|"tour";

export const moduleHelp:Record<GuideModule,{copy:Translation;method:string;lessons:Exclude<LessonId,"tour">[]}>={
  explore:{copy:["Choose a measured feature in the inspector. Click a position for its source value. Each legend shows its own transform and range.",
    "在检查器选择测量特征，点击位点读取源数值。各图例分别标注变换及范围。"],method:"representations",lessons:["expression","region"]},
  graph:{copy:["Compare the outgoing neighborhoods of matched positions. Spatial uses coordinates; feature and fusion graphs use molecular representations.",
    "比较配对位点的出邻域。空间图采用坐标，特征图和融合图采用分子表示。"],method:"knn",lessons:["neighbors"]},
  clustering:{copy:["Select a model and inspect the finished partition. The full-source feature picker links distributions and spatial expression.",
    "选择模型并查看计算完成的分区。完整源矩阵特征选择器联动分布图与空间表达。"],method:"kmeans",lessons:["fusion","interpretation","region"]},
  compare:{copy:["Choose compatible partitions of this slice. Overlap and matched colors describe agreement between predictions.",
    "比较同一切片的兼容分区。重合度和匹配配色描述预测分区之间的一致性。"],method:"matching",lessons:["comparison","preserve"]},
};
