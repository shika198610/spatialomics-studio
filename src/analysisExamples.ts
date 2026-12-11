import {workspaceHref} from "./datasets";
import type {Config,WorkspaceMode} from "./analysisApi";
import type {Slice} from "./data";
import {positionVersion} from "./spatialSelection";
import evidence from "./caseData.json";

type Text=[string,string];
export type AnalysisExample={
  id:string;title:Text;description:Text;note:Text;dataset:"hln"|"brain-atac";module:WorkspaceMode;
  image:string;source:string;view:string;modality?:string;config?:Config;weights?:Record<string,number>;
  graph?:{k:number;modality:string;counterpart:string}; features?:Record<string,string>;roi?:string[];
};
const model:Config={algorithm:"kmeans",clusters:6,seed:42,k:12};
const balanced={RNA:.5,Protein:.5};
export const analysisExamples:AnalysisExample[]=[
  {id:"expression",dataset:"hln",module:"explore",view:"multi",image:"previews/hln.png",
    title:["Paired spatial expression","配对空间表达"], description:["Compare MS4A1 RNA and antibody measurements on the same human lymph node slice.","在人类淋巴结的同一切片上查看 MS4A1 RNA 和抗体测量。"],
    note:["Read each color scale separately.","分别读取两幅图的色阶。"],source:"public/data/hln.json",features:evidence.features.hln},
  {id:"neighborhood",dataset:"hln",module:"graph",view:"agreement",image:"learn/network.png",
    title:["Neighborhood overlap","跨组学邻域重合"],description:["Compare the K = 12 spatial and protein graphs at the selected position and across the tissue.","比较 K = 12 的空间和蛋白质图，查看选中位点及全切片。"],
    note:["Jaccard describes overlap of outgoing neighbors.","Jaccard 描述出邻居集合的重合。"],source:"docs/experiments/phase3a/hln-jaccard.csv.gz",
    graph:{k:12,modality:"Spatial",counterpart:"Protein"}},
  {id:"fusion",dataset:"hln",module:"clustering",view:"maps",image:"learn/partitions.png",
    title:["Balanced multimodal clustering","等权多组学聚类"],description:["Explore the 50:50 RNA–protein K-means partition in tissue and UMAP, with six clusters and seed 42.","用空间图和 UMAP 查看 RNA 与蛋白质等权融合结果。K-means 分为六簇，种子为 42。"],
    note:["Clusters are exploratory partitions.","聚类用于探索性分区。"],source:"docs/experiments/phase3a/hln-labels.csv.gz",config:model,modality:"Fusion",weights:balanced},
  {id:"chromatin",dataset:"brain-atac",module:"explore",view:"multi",image:"previews/brain-atac.png",
    title:["Chromatin and transcription","染色质与转录"],description:["Explore Mbp RNA and an ATAC peak in a paired mouse brain slice.","在小鼠脑配对切片中查看 Mbp RNA 和一个 ATAC 峰。"],
    note:["An ATAC peak denotes a measured genomic interval.","ATAC 峰代表一个实际测量的基因组区间。"],
    source:"public/data/brain-atac.json",features:evidence.features["brain-atac"]},
  {id:"region",dataset:"hln",module:"clustering",view:"maps",image:"learn/region.png",
    title:["Interpret a tissue region","解读组织区域"],description:["Open an exported set of 277 positions and inspect its cluster composition.","载入从工作台导出的 277 个位点，检查区域的聚类组成。"],
    note:["Region statistics describe the selection. Clustering uses the whole slice.","区域统计描述选区。聚类使用完整切片。"],
    source:"docs/exports/phase2d1/v051/hln-roi.csv",config:model,modality:"RNA",roi:evidence.roi},
  {id:"comparison",dataset:"hln",module:"compare",view:"sankey",image:"learn/compare.png",
    title:["Compare predicted partitions","比较预测分区"],description:["Compare RNA, protein and equal fusion with a shared-position Sankey diagram.","用共享位点桑基图比较 RNA、蛋白质和等权融合三个分区。"],
    note:["Overlap describes agreement between predictions.","重合度描述预测结果之间的一致性。"],
    source:"docs/experiments/phase3a/comparisons.csv",config:model,weights:balanced},
];

export const exampleHref=(example:AnalysisExample)=>workspaceHref(example.dataset)+"?module="+example.module+"&example="+example.id;
export const exampleById=(id?:string|null)=>analysisExamples.find(example=>example.id===id);
export const exampleVersion=(example:AnalysisExample)=>evidence.versions[example.dataset];
export const validExample=(example:AnalysisExample,data:Slice)=>positionVersion(data.spots)===exampleVersion(example).positions;
export const exampleCenter=evidence.center;
