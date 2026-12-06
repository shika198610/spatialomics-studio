import { useEffect, useState } from "react";
import type { Dataset } from "./datasets";

export type Modality = "RNA" | "Protein";
export type Spot = [string, number, number];
export interface Slice {
  schema: 1;
  spots: Spot[];
  features: Record<Modality, Record<string, number[]>>;
  dimensions: Record<Modality, number>;
  default: Record<Modality, string>;
  spacing: number;
}

const cache = new Map<Dataset["id"], Slice>();

export function useSlice(dataset: Dataset, enabled = true) {
  const [retry, setRetry] = useState(0);
  const [failure, setFailure] = useState<{id: Dataset["id"]; attempt: number}>();
  const [, setLoaded] = useState(0);
  useEffect(() => {
    if (!enabled || cache.has(dataset.id)) return;
    const abort = new AbortController();
    fetch(import.meta.env.BASE_URL + dataset.file, { signal: abort.signal })
      .then((r) => {
        if (!r.ok) throw Error(String(r.status));
        return r.json();
      })
      .then((d: Slice) => {
        if (d.schema !== 1 || !Array.isArray(d.spots) || d.spots.length !== dataset.count ||
            !Number.isFinite(d.spacing) || d.spacing <= 0 ||
            d.spots.some(([id,x,y]) => !id || !Number.isFinite(x) || !Number.isFinite(y)))
          throw Error("Slice format");
        for (const m of ["RNA", "Protein"] as const) {
          if (
            !Object.hasOwn(d.features[m],d.default[m]) ||
            d.dimensions[m] !== dataset.dimensions[m] ||
            dataset.coverage[m] !== Object.keys(d.features[m]).length ||
            Object.values(d.features[m]).some(
              (v) => !Array.isArray(v) || v.length !== d.spots.length ||
                v.some(x => !Number.isFinite(x) || x < 0),
            )
          )
            throw Error("Feature shape");
        }
        if (!abort.signal.aborted) {
          cache.set(dataset.id,d);
          setLoaded(n => n+1);
        }
      })
      .catch(() => {
        if (!abort.signal.aborted) setFailure({id:dataset.id,attempt:retry});
      });
    return () => abort.abort();
  }, [dataset, enabled, retry]);
  return { data: cache.get(dataset.id), error: failure?.id === dataset.id && failure.attempt === retry,
    retry: () => setRetry(n => n+1) };
}
