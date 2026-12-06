import facts from "./dataset-facts.json";
import type { Modality } from "./data";

export const paper = "https://doi.org/10.1038/s41592-024-02316-4";
export const license = "https://creativecommons.org/licenses/by/4.0/";
const glue = { source: "https://zenodo.org/records/10362607", credit: "Long · SpatialGlue / Zenodo" };

const metadata = {
  hln: {
    name: ["Human Lymph Node", "人类淋巴结"], tissue: ["Human · lymph node", "人 · 淋巴结"],
    assay: "Visium CytAssist", source: "https://zenodo.org/records/14591305",
    credit: "Huang · PRAGA / Zenodo", reference: ["Unmapped label file", "有标签文件，映射未验证"],
  },
  spleen: {
    ...glue, name: ["Mouse Spleen", "小鼠脾脏"], tissue: ["Mouse · spleen", "小鼠 · 脾脏"],
    assay: "SPOTS", reference: ["Unavailable in selected files", "所选文件未提供"],
  },
  thymus: {
    ...glue, name: ["Mouse Thymus", "小鼠胸腺"], tissue: ["Mouse · thymus", "小鼠 · 胸腺"],
    assay: "Stereo-CITE-seq", reference: ["Unavailable in selected files", "所选文件未提供"],
  },
} satisfies Record<string, {
  name: [string,string]; tissue: [string,string]; assay: string; source: string;
  credit: string; reference: [string,string];
}>;

export type DatasetId = keyof typeof metadata;
export const defaultDataset: DatasetId = "hln";
export const isDatasetId = (s: string): s is DatasetId => Object.hasOwn(metadata,s);
export const workspaceHref = (id: DatasetId) => "#/workspace/" + id;
export const datasets = (Object.keys(metadata) as DatasetId[]).map(id => ({
  id, ...metadata[id], ...facts[id], file: "data/" + id + ".json",
  modalities: ["RNA","Protein"] as Modality[],
  scales: { RNA: "log", Protein: "linear" } as const,
  license, paper,
  processing: ["Published matrix · upstream processing unverified", "发布矩阵 · 上游处理未经核实"] as const,
}));
export type Dataset = (typeof datasets)[number];
export const getDataset = (id: DatasetId) => datasets.find(d => d.id === id)!;

