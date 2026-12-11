import { useEffect, useEffectEvent, useRef, useState } from "react";
import type { Slice } from "./data";
import { publicDemo } from "./deployment";

export type Model = string;
export type GraphType = string;
export type Weights = Record<string, number>;
export type Algorithm = "kmeans" | "spectral";
export type WorkspaceMode = "explore" | "graph" | "clustering" | "compare" | "guided";

export interface Config {
  algorithm: Algorithm;
  clusters: number;
  k: number;
  seed: number;
  weights?: Weights | null;
}
export interface Result<T> {
  configuration: T;
  positions: string[];
  compute_ms: number;
  request_ms: number;
  cached: boolean;
  engine_revision: string;
  dataset_info: {dataset:string;source_sha256:Record<string,string>;modalities:Record<string,{preprocessing:string;input_state:string}>;spatial_version:string};
}
export type GraphConfig = {dataset: string; modality: GraphType; k: number; weights?: Weights | null};
export interface GraphResult extends Result<GraphConfig> {
  neighbors: number[][];
  distances: number[][];
  display_edges: [number, number][];
  statistics: {
    nodes: number; directed_edges: number; undirected_edges: number;
    mean_undirected_degree: number; components: number; display_edges: number;
  };
}
export interface Grouping {
  modality: Model;
  display?: string;
  embedding?: [number,number][];
  labels: number[];
  sizes: number[];
  warnings: string[];
  spectral: { k: number; components: number; bandwidth: number } | null;
}
export type ClusterResult = Grouping & Result<Config & { modality: Model }> & {
  embedding: [number, number][];
  embedding_ms: number;
};
export type Comparison = Result<Config> & {
  results: Grouping[];
  agreement: { left: Model; right: Model; ari: number; nmi: number }[];
};
export type PrepSummary = Result<{dataset: string}> & {
  modalities: Record<Model, {
    source_features: number; selected_features: number; components: number;
    method: string; reduction?: string; explained_fraction: number;
    first_component_depth_pearson?: number|null; dropped_first_component?: boolean;
  }>;
};
export type RequestError = {code: string; message: string};
export interface TaskState {
  operation: string; parameters: Record<string, unknown>;
  status: "queued" | "running" | "completed" | "failed" | "cancelled";
  stage: string; detail: string | null; completed: number; total: number | null;
  items: [number, number] | null; elapsed_ms: number;
  error: RequestError | null; result: {dataset: string} | null;
}
type ProgressObserver = (id: string, state: TaskState | null)=>void;

export async function readTask(id: string, signal: AbortSignal): Promise<TaskState | null> {
  const response = await fetch("/api/tasks/"+id,{signal,cache:"no-store"});
  return response.status===200?response.json():null;
}

function observeTask(id: string, signal: AbortSignal, progress: ProgressObserver) {
  const polling = new AbortController();
  const cancel = ()=>{
    // The server cancels only work that has not entered the compute lock.
    fetch("/api/tasks/"+id,{method:"DELETE",keepalive:true}).catch(()=>{});
  };
  signal.addEventListener("abort",cancel,{once:true});
  let timer=window.setTimeout(poll,380);
  async function poll() {
    try {
      const state=await readTask(id,polling.signal);
      if (state && !polling.signal.aborted) progress(id,state);
    } catch {}
    if (!polling.signal.aborted) timer=window.setTimeout(poll,360);
  }
  return ()=>{
    polling.abort();
    window.clearTimeout(timer);
    signal.removeEventListener("abort",cancel);
    progress(id,null);
  };
}

export async function request<T>(
  path: string, signal: AbortSignal, parameters?: object, slice?: Slice, progress?: ProgressObserver,
): Promise<T> {
  let response: Response;
  const id=progress&&parameters?crypto.randomUUID().replaceAll("-",""):undefined;
  const stop=id&&progress?observeTask(id,signal,progress):undefined;
  try {
    try {
      response = await fetch("/api/" + path, parameters
        ? {method: "POST",headers: {"Content-Type":"application/json",...(id?{"X-Studio-Task":id}:{})},
            body: JSON.stringify(parameters), signal}
        : {signal});
    } catch {
      throw {code: "offline",message:"Analysis service unavailable."};
    }
    const payload = await response.json().catch(() => null);
    if (!response.ok || payload === null) {
      const detail = payload?.detail;
      if (detail?.code) throw detail;
      if (response.status === 422) throw {code:"invalid_parameters",message:"Check the analysis parameters."};
      throw {code:response.status >= 500 && payload ? "server_error" : "offline",message:"Analysis service could not respond."};
    }
    if (slice && (payload.positions?.length !== slice.spots.length ||
        !slice.spots.every(([id], i) => payload.positions[i] === id))) {
      throw {code:"position_mismatch",message:"Result position IDs differ from the displayed slice."};
    }
    return payload as T;
  } finally {
    stop?.();
  }
}

function useTaskProgress() {
  const [updates,setUpdates]=useState<Record<string,TaskState>>({});
  const update:ProgressObserver=(id,state)=>setUpdates(previous=>{
    if (state) return {...previous,[id]:state};
    if (!(id in previous)) return previous;
    const next={...previous};
    delete next[id];
    return next;
  });
  const progress=Object.values(updates);
  return {update,clear:()=>setUpdates({}),current:progress.find(task=>task.status==="running")??progress[0],count:progress.length};
}

export function useCalculation<T>() {
  const controller = useRef<AbortController | null>(null);
  const [result, setResult] = useState<{value: T; key: string}>();
  const [error, setError] = useState<RequestError>();
  const [started, setStarted] = useState<number | null>(null);
  const progress=useTaskProgress();

  useEffect(() => () => {
    controller.current?.abort();
    controller.current = null;
  }, []);

  async function run(key: string, job: (signal: AbortSignal, progress: ProgressObserver) => Promise<T>) {
    if (controller.current) return;
    const pending = new AbortController();
    controller.current = pending;
    setError(undefined);
    setStarted(Date.now());
    progress.clear();
    try {
      const value = await job(pending.signal,(id,state)=>{if(!pending.signal.aborted) progress.update(id,state);});
      if (!pending.signal.aborted) setResult({value, key});
    } catch (failure) {
      if (!pending.signal.aborted) setError(failure as RequestError);
    } finally {
      if (controller.current === pending) {
        controller.current = null;
        setStarted(null);
      }
    }
  }

  return {result,error,started,run,task:progress.current,restore:(value:T,key:string)=>setResult({value,key})};
}

export function useAutomaticCalculation<T>(key: string, enabled: boolean, delay: number,
  job: (signal: AbortSignal, progress: ProgressObserver) => Promise<T>) {
  const [result, setResult] = useState<{value: T; key: string}>();
  const [failure, setFailure] = useState<{error: RequestError; key: string}>();
  const [running, setRunning] = useState<{key: string; time: number}>();
  const [retry, setRetry] = useState(0);
  const progress=useTaskProgress();
  const execute = useEffectEvent((signal: AbortSignal) => job(signal,(id,state)=>{if(!signal.aborted) progress.update(id,state);}));
  const settled = result?.key === key;
  useEffect(() => {
    if (!enabled || settled) return;
    const pending = new AbortController();
    setFailure(undefined);
    progress.clear();
    const timer = window.setTimeout(async () => {
      setRunning({key, time: Date.now()});
      try {
        const value = await execute(pending.signal);
        if (!pending.signal.aborted) setResult({value, key});
      } catch (error) {
        if (!pending.signal.aborted) setFailure({error: error as RequestError, key});
      } finally {
        if (!pending.signal.aborted) setRunning(undefined);
      }
    }, delay);
    return () => {
      window.clearTimeout(timer);
      pending.abort();
      setRunning(undefined);
    };
  }, [delay, enabled, key, retry, settled]);

  const error = failure?.key === key && enabled ? failure.error : undefined;
  return {result, error, stale: !!result && !settled,
    started: enabled && running?.key === key ? running.time : null,
    scheduled: enabled && !settled && !error && running?.key !== key, task:running?.key===key?progress.current:undefined,
    retry: () => setRetry(n => n + 1),
    restore: (value:T,savedKey:string)=>{setRunning(undefined);setFailure(undefined);setResult({value,key:savedKey});}};
}

export function useAnalysisHealth(enabled: boolean) {
  const [generation, setGeneration] = useState(0);
  const [health, setHealth] = useState<"checking"|"ready"|"offline"|"timeout">("checking");
  useEffect(() => {
    if(!enabled)return;
    let ended=false,controller:AbortController|undefined;
    async function check(){
      if(controller||ended)return;
      const probe=new AbortController();
      controller=probe;
      const timer=window.setTimeout(()=>{
        if(!ended)setHealth("timeout");
        probe.abort();
      },publicDemo?60_000:8_000);
      try{
        const value=await request<{status:string}>("health",probe.signal);
        if(!ended&&!probe.signal.aborted)setHealth(value.status==="ready"?"ready":"offline");
      }catch{
        if(!ended&&!probe.signal.aborted)setHealth("offline");
      }finally{
        window.clearTimeout(timer);
        controller=undefined;
      }
    }
    // An open browser tab must not keep a request-driven public instance warm.
    const poll=publicDemo?undefined:window.setInterval(()=>{if(!document.hidden)void check();},15_000);
    const retryOnline=()=>{if(!document.hidden)void check();};
    window.addEventListener("online",retryOnline);
    void check();
    return ()=>{ended=true;controller?.abort();window.clearInterval(poll);window.removeEventListener("online",retryOnline);};
  }, [enabled, generation]);
  return {health,retry:()=>{setHealth("checking");setGeneration(n=>n+1);}};
}

