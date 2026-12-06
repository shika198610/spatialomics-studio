import { useEffect, useEffectEvent, useRef, useState } from "react";
import type { Slice } from "./data";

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
    method: string; explained_fraction: number;
  }>;
};
export type RequestError = {code: string; message: string};

export async function request<T>(
  path: string, signal: AbortSignal, parameters?: object, slice?: Slice,
): Promise<T> {
  let response: Response;
  try {
    response = await fetch("/api/" + path, parameters
      ? { method: "POST", headers: { "Content-Type": "application/json" },
          body: JSON.stringify(parameters), signal }
      : { signal });
  } catch {
    throw {code: "offline", message: "Analysis service unavailable."};
  }
  const payload = await response.json().catch(() => null);
  if (!response.ok || payload === null) {
    const detail = payload?.detail;
    if (detail?.code) throw detail;
    if (response.status === 422) throw { code: "invalid_parameters", message: "Check the analysis parameters." };
    throw { code: response.status >= 500 && payload ? "server_error" : "offline",
      message: "Analysis service could not respond." };
  }
  if (slice && (payload.positions?.length !== slice.spots.length ||
      !slice.spots.every(([id], i) => payload.positions[i] === id))) {
    throw { code: "position_mismatch", message: "Result position IDs differ from the displayed slice." };
  }
  return payload as T;
}

export function useCalculation<T>() {
  const controller = useRef<AbortController | null>(null);
  const [result, setResult] = useState<{value: T; key: string}>();
  const [error, setError] = useState<RequestError>();
  const [started, setStarted] = useState<number | null>(null);

  useEffect(() => () => {
    controller.current?.abort();
    controller.current = null;
  }, []);

  async function run(key: string, job: (signal: AbortSignal) => Promise<T>) {
    if (controller.current) return;
    const pending = new AbortController();
    controller.current = pending;
    setError(undefined);
    setStarted(Date.now());
    try {
      const value = await job(pending.signal);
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

  return { result, error, started, run };
}

export function useAutomaticCalculation<T>(key: string, enabled: boolean, delay: number,
  job: (signal: AbortSignal) => Promise<T>) {
  const [result, setResult] = useState<{value: T; key: string}>();
  const [failure, setFailure] = useState<{error: RequestError; key: string}>();
  const [running, setRunning] = useState<{key: string; time: number}>();
  const [retry, setRetry] = useState(0);
  const execute = useEffectEvent((signal: AbortSignal) => job(signal));
  const settled = result?.key === key;
  useEffect(() => {
    if (!enabled || settled) return;
    const pending = new AbortController();
    setFailure(undefined);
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
    scheduled: enabled && !settled && !error && running?.key !== key,
    retry: () => setRetry(n => n + 1)};
}

export function useAnalysisHealth(enabled: boolean) {
  const [generation, setGeneration] = useState(0);
  const [health, setHealth] = useState<"checking" | "ready" | "offline">("checking");
  useEffect(() => {
    if (!enabled) return;
    const controller = new AbortController();
    setHealth("checking");
    const timeout = window.setTimeout(() => {
      controller.abort();
      setHealth("offline");
    }, 3500);
    request<{status: string}>("health", controller.signal)
      .then(value => { if (!controller.signal.aborted) setHealth(value.status === "ready" ? "ready" : "offline"); })
      .catch(() => { if (!controller.signal.aborted) setHealth("offline"); })
      .finally(() => window.clearTimeout(timeout));
    return () => {
      window.clearTimeout(timeout);
      controller.abort();
    };
  }, [enabled, generation]);
  return { health, retry: () => setGeneration(n => n + 1) };
}

