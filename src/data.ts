import { useEffect, useState } from "react";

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

export function useSlice(retry: number) {
  const [data, setData] = useState<Slice | null>(null);
  const [error, setError] = useState(false);
  useEffect(() => {
    const abort = new AbortController();
    setError(false);
    fetch(import.meta.env.BASE_URL + "data/hln.json", { signal: abort.signal })
      .then((r) => {
        if (!r.ok) throw Error(String(r.status));
        return r.json();
      })
      .then((d: Slice) => {
        if (d.schema !== 1 || !Array.isArray(d.spots) || !d.spots.length ||
            !Number.isFinite(d.spacing) || d.spacing <= 0 ||
            d.spots.some(([id,x,y]) => !id || !Number.isFinite(x) || !Number.isFinite(y)))
          throw Error("Slice format");
        for (const m of ["RNA", "Protein"] as const) {
          if (
            !Object.hasOwn(d.features[m],d.default[m]) ||
            !Number.isInteger(d.dimensions[m]) ||
            d.dimensions[m] < Object.keys(d.features[m]).length ||
            Object.values(d.features[m]).some(
              (v) => !Array.isArray(v) || v.length !== d.spots.length ||
                v.some(x => !Number.isFinite(x) || x < 0),
            )
          )
            throw Error("Feature shape");
        }
        if (!abort.signal.aborted) setData(d);
      })
      .catch(() => {
        if (!abort.signal.aborted) setError(true);
      });
    return () => abort.abort();
  }, [retry]);
  return { data, error };
}
