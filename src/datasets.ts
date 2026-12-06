import facts from "./dataset-facts.json";
import manifest from "./dataset-registry.json";
import { useText } from "./i18n";

type Translation = [string, string];
type DisplayMode = "log" | "linear";
type ModalityType = { name: Translation; display_scale: DisplayMode };
type ModalityConfig = { id: string; type: string; name?: Translation; display_scale?: DisplayMode };
type DatasetConfig = {
  name: Translation; tissue: Translation; assay: string; credit: string; release_doi: string;
  license: string; paper: string; reference: Translation; browse_file: string; modalities: ModalityConfig[];
};
type DatasetFacts = {
  count: number; dimensions: Record<string,number>; coverage: Record<string,number>; bounds: number[][];
};

export function makeRegistry(config: Record<string,DatasetConfig>, traits: Record<string,ModalityType>,
  facts: Record<string,DatasetFacts>) {
  return Object.entries(config).map(([id, entry]) => {
    const description = Object.fromEntries(entry.modalities.map(m => [m.id, {
      name: m.name ?? traits[m.type]?.name ?? [m.id, m.id] as Translation,
      scale: m.display_scale ?? traits[m.type]?.display_scale ?? "linear",
    }]));
    return {
      ...entry, ...facts[id], id, file: entry.browse_file, source: "https://doi.org/" + entry.release_doi,
      modalities: entry.modalities.map(m => m.id), description,
    };
  });
}

export type DatasetId = string;
export const defaultDataset = manifest.default_dataset;
export const isDatasetId = (id: string) => Object.hasOwn(manifest.datasets, id);
export const workspaceHref = (id: DatasetId) => "#/workspace/" + id;
export const datasets = makeRegistry(
  manifest.datasets as unknown as Record<string,DatasetConfig>,
  manifest.modality_types as unknown as Record<string,ModalityType>, facts,
);
export type Dataset = (typeof datasets)[number];
export const getDataset = (id: DatasetId) => datasets.find(d => d.id === id)!;
export const paper = datasets[0].paper;

export function useModalityName(dataset: Dataset) {
  const t = useText();
  return (id: string) => {
    if (id === "Spatial") return t("Spatial","空间");
    if (id === "Fusion") return t("Fusion","融合");
    const description = dataset.description[id];
    return description ? t(...description.name) : id;
  };
}

