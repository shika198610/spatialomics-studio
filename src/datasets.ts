import { createContext, useCallback, useContext, useEffect, useState } from "react";
import facts from "./dataset-facts.json";
import manifest from "./dataset-registry.json";
import previews from "./dataset-previews.json";
import { useText } from "./i18n";
import { publicDemo } from "./deployment";

type Translation = [string, string];
type DisplayMode = "log" | "linear";
type ModalityType = { name: Translation; display_scale: DisplayMode; feature_kind?: Translation; measurement?: Translation };
type Preview = {file:string; modality:string; feature:string; scale:string; min:number; max:number};
type ModalityConfig = { id: string; type: string; name?: Translation; display_scale?: DisplayMode; measurement?: Translation };
type DatasetConfig = {
  name: Translation; tissue: Translation; assay: string; credit: string; release_doi: string;
  license: string; paper: string; citation?: string; reference: Translation; browse_file: string; modalities: ModalityConfig[];
  species?: Translation; local?: boolean; preview?:Preview;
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
      feature: traits[m.type]?.feature_kind ?? ["Feature","特征"] as Translation,
      measurement: m.measurement ?? traits[m.type]?.measurement ?? ["Published matrix value","发布矩阵数值"] as Translation,
    }]));
    return {
      ...entry, ...facts[id], id, file: entry.browse_file,
      preview:entry.preview??(previews as Record<string,Preview>)[id],
      source: entry.release_doi ? "https://doi.org/" + entry.release_doi : "",
      species: entry.species ?? entry.tissue.map(label=>label.split(" · ")[0]) as Translation,
      modalities: entry.modalities.map(m => m.id), description,
      modalityKinds:Object.fromEntries(entry.modalities.map(m=>[m.id,{id:m.type,name:traits[m.type]?.name??description[m.id].name}])),
    };
  });
}

export type DatasetId = string;
export const defaultDataset = manifest.default_dataset;
export const releaseVersion = "v1.0.0";
export const workspaceHref = (id: DatasetId) => "#/workspace/" + id;
export const datasets = makeRegistry(
  manifest.datasets as unknown as Record<string,DatasetConfig>,
  manifest.modality_types as unknown as Record<string,ModalityType>, facts,
);
export type Dataset = (typeof datasets)[number];
export const paper = datasets[0].paper;
export const Catalog = createContext({entries:datasets,refresh:async()=>{}});
export const useDatasets = () => useContext(Catalog).entries;
export const useRefreshCatalog = () => useContext(Catalog).refresh;

export function useLocalCatalog() {
  const [local, setLocal] = useState<Dataset[]>([]);
  const [ready, setReady] = useState(false);
  const refresh = useCallback(async(signal?:AbortSignal)=>{
    try {
      if (publicDemo) return;
      const response=await fetch("/api/local-datasets",{signal,cache:"no-store"});
      if (!response.ok||!response.headers.get("content-type")?.includes("application/json")) return;
      const catalog: {datasets: Record<string,DatasetConfig>; facts: Record<string,DatasetFacts>} = await response.json();
      if (!signal?.aborted) setLocal(makeRegistry(catalog.datasets,
        manifest.modality_types as unknown as Record<string,ModalityType>,catalog.facts));
    } catch {} finally {
      if (!signal?.aborted) setReady(true);
    }
  },[]);
  useEffect(() => {
    const controller = new AbortController();
    refresh(controller.signal);
    return ()=>controller.abort();
  },[refresh]);
  return {entries:[...datasets,...local], ready, refresh};
}

export function useModalityName(dataset: Dataset) {
  const t = useText();
  return (id: string) => {
    if (id === "Spatial") return t("Spatial","空间");
    if (id === "Fusion") return t("Fusion","融合");
    const description = dataset.description[id];
    return description ? t(...description.name) : id;
  };
}

