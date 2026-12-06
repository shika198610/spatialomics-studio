import { useEffect, useState } from "react";
import type { Dataset } from "./datasets";

export type Modality = string;
export type Spot = [string, number, number];
export interface Slice {
  schema: 1;
  spots: Spot[];
  features: Record<Modality, Record<string, number[]>>;
  dimensions: Record<Modality, number>;
  default: Record<Modality, string>;
  spacing: number;
}
export type SliceLoad = {id:string; phase:"download"|"validate"; started:number; bytes:number; total:number|null};

const cache = new Map<Dataset["id"], Slice>();

export function useSlice(dataset: Dataset, enabled = true) {
  const [retry, setRetry] = useState(0);
  const [failure, setFailure] = useState<{id: Dataset["id"]; attempt: number}>();
  const [loading,setLoading]=useState<SliceLoad>();
  const [, setLoaded] = useState(0);
  useEffect(() => {
    if (!enabled || cache.has(dataset.id)) return;
    const abort = new AbortController();
    const path=dataset.local?dataset.file:import.meta.env.BASE_URL + dataset.file;
    const start:SliceLoad={id:dataset.id,phase:"download",started:Date.now(),bytes:0,total:null};
    setLoading(start);
    fetch(path, {signal: abort.signal, cache:dataset.local?"no-store":"default"})
      .then(async (r) => {
        if (!r.ok) throw Error(String(r.status));
        const reader=r.body?.getReader();
        if (!reader) return r.json();
        const length=Number(r.headers.get("content-length"));
        const total=!r.headers.get("content-encoding")&&length>0?length:null;
        const decoder=new TextDecoder();
        let bytes=0, last=0, document="";
        while (true) {
          const {done,value}=await reader.read();
          if (done) break;
          bytes+=value.byteLength;
          document+=decoder.decode(value,{stream:true});
          if (!abort.signal.aborted&&Date.now()-last>=100) {
            setLoading({...start,bytes,total});
            last=Date.now();
          }
        }
        if (!abort.signal.aborted) setLoading({...start,phase:"validate",bytes,total});
        return JSON.parse(document+decoder.decode());
      })
      .then((d: Slice) => {
        if (d.schema !== 1 || !Array.isArray(d.spots) || d.spots.length !== dataset.count ||
            !Number.isFinite(d.spacing) || d.spacing <= 0 ||
            d.spots.some(([id,x,y]) => !id || !Number.isFinite(x) || !Number.isFinite(y)))
          throw Error("Slice format");
        for (const m of dataset.modalities) {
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
  return { data: cache.get(dataset.id), loading:loading?.id===dataset.id?loading:undefined,
    error: failure?.id === dataset.id && failure.attempt === retry,
    retry: () => setRetry(n => n+1) };
}
