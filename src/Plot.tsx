import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Maximize, Minus, Plus } from "lucide-react";
import { createPlotMotion, type GraphLayer } from "./plotMotion";
import type { Modality, Slice } from "./data";
import { useText } from "./i18n";

export type View = { x: number; y: number; k: number };
export const origin: View = { x: 0, y: 0, k: 1 };
export type DisplayScale = "linear" | "log";
const displayValue = (x: number, mode: DisplayScale) =>
  mode === "log" ? Math.log1p(x) : x;
const anchors = [
  "440154",
  "482878",
  "3e4989",
  "31688e",
  "26828e",
  "1f9e89",
  "35b779",
  "6ece58",
  "b5de2b",
  "fde725",
];
export const ramp =
  "linear-gradient(to right," + anchors.map((c) => "#" + c).join(",") + ")";
const colors = Array.from({ length: 256 }, (_, i) => {
  const f = (i / 255) * (anchors.length - 1),
    a = Math.floor(f),
    b = Math.min(a + 1, anchors.length - 1);
  const rgb = [0, 2, 4].map((j) =>
    Math.round(
      parseInt(anchors[a].slice(j, j + 2), 16) * (1 - f + a) +
        parseInt(anchors[b].slice(j, j + 2), 16) * (f - a),
    ),
  );
  return "rgb(" + rgb.join(",") + ")";
});
export function Legend({
  values,
  mode,
}: {
  values: number[];
  mode: DisplayScale;
}) {
  const t = useText(),
    [lo, hi] = useMemo(
      () => [Math.min(...values), Math.max(...values)],
      [values],
    );
  return (
    <div className="legend">
      <span>
        {t("Display level", "显示值")} · {mode === "log" ? "ln(1+X)" : "X"}
      </span>
      <div>
        <small>{displayValue(lo, mode).toFixed(mode === "log" ? 2 : 0)}</small>
        <i style={{ background: ramp }} />
        <small>{displayValue(hi, mode).toFixed(mode === "log" ? 2 : 0)}</small>
      </div>
    </div>
  );
}
export function PlotTools({
  view,
  onView,
}: {
  view: View;
  onView: (v: View) => void;
}) {
  const t = useText();
  return (
    <div className="plot-tools">
      {[
        [Minus, t("Zoom out", "缩小"), 0.8],
        [Plus, t("Zoom in", "放大"), 1.25],
        [Maximize, t("Reset view", "复位视图"), 0],
      ].map(([Icon, label, factor]) => {
        const I = Icon as typeof Plus;
        return (
          <button
            key={String(label)}
            title={String(label)}
            aria-label={String(label)}
            onClick={() =>
              onView(
                factor
                  ? {
                      ...view,
                      k: Math.max(0.5, Math.min(16, view.k * Number(factor))),
                    }
                  : origin,
              )
            }
          >
            <I size={15} />
          </button>
        );
      })}
    </div>
  );
}
export type PlotLayer =
  | GraphLayer
  | { kind: "clusters"; labels: number[]; colors: readonly string[]; highlighted: number | null;
      coordinates?: [number, number][] };

export function Plot({
  data,
  mod,
  feature,
  view,
  onView,
  selected = null,
  onSelect,
  onClear,
  size = 1,
  opacity = 1,
  dark = false,
  mode = "linear",
  layer,
}: {
  data: Slice;
  mod: Modality;
  feature: string;
  view: View;
  onView: (v: View) => void;
  selected?: number | null;
  onSelect?: (i: number) => void;
  onClear?: () => void;
  size?: number;
  opacity?: number;
  dark?: boolean;
  mode?: DisplayScale;
  layer?: PlotLayer;
}) {
  const ref = useRef<HTMLCanvasElement>(null),
    host = useRef<HTMLDivElement>(null);
  const [motion] = useState(createPlotMotion);
  const [reduced, setReduced] = useState(() => window.matchMedia("(prefers-reduced-motion: reduce)").matches);
  useEffect(() => {
    const preference=window.matchMedia("(prefers-reduced-motion: reduce)");
    const update=()=>setReduced(preference.matches);
    preference.addEventListener("change",update);
    return ()=>preference.removeEventListener("change",update);
  },[]);
  const t = useText(),
    [box, setBox] = useState([1, 1]),
    [hover, setHover] = useState<{ i: number; x: number; y: number; open: boolean } | null>(
      null,
    );
  const drag = useRef<{ x: number; y: number; v: View; moved: boolean } | null>(
    null,
  );
  const values = data.features[mod][feature];
  const coordinates = layer?.kind === "clusters" ? layer.coordinates : undefined;
  const spots = useMemo(() => coordinates
    ? data.spots.map(([id], i): [string, number, number] => [id, coordinates[i][0], -coordinates[i][1]])
    : data.spots, [data, coordinates]);
  const geometry = useMemo(() => {
    const xs = spots.map((p) => p[1]),
      ys = spots.map((p) => p[2]);
    const x0 = Math.min(...xs),
      x1 = Math.max(...xs),
      y0 = Math.min(...ys),
      y1 = Math.max(...ys);
    const spacing = coordinates ? Math.max(x1-x0, y1-y0, 0.01) / Math.sqrt(spots.length) * 0.6 : data.spacing;
    const cells = new Map<string, number[]>(),
      step = spacing * 2;
    spots.forEach((p, i) => {
      const key = Math.floor(p[1] / step) + "," + Math.floor(p[2] / step);
      if (!cells.has(key)) cells.set(key, []);
      cells.get(key)!.push(i);
    });
    return {
      cx: (x0 + x1) / 2,
      cy: (y0 + y1) / 2,
      w: x1 - x0 + spacing,
      h: y1 - y0 + spacing,
      spacing,
      cells,
      step,
    };
  }, [data.spacing, coordinates, spots]);
  const paint = useMemo(() => {
    const transformed = values.map((v) => displayValue(v, mode)),
      lo = Math.min(...transformed),
      hi = Math.max(...transformed);
    return transformed.map(
      (v) => colors[Math.round(((v - lo) / (hi - lo || 1)) * 255)],
    );
  }, [values, mode]);
  useLayoutEffect(() => {
    const el = host.current!;
    const ro = new ResizeObserver(() =>
      setBox(box => box[0] === el.clientWidth && box[1] === el.clientHeight
        ? box : [el.clientWidth, el.clientHeight]),
    );
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const [w, h] = box,
    scale = Math.min((w * 0.85) / geometry.w, (h * 0.88) / geometry.h) * view.k;
  const cx = geometry.cx + view.x,
    cy = geometry.cy + view.y;
  const radius = layer?.kind === "clusters" ? 2.1 * size
    : Math.max(0.65, geometry.spacing * 0.43 * scale * size);
  const graphHover=layer?.kind==="graph" && hover?.open ? hover.i : null;
  const clusterLabels=layer?.kind==="clusters"?layer.labels:undefined;
  const previousLabels=useRef(clusterLabels);
  useLayoutEffect(()=>{
    const previous=previousLabels.current;
    previousLabels.current=clusterLabels;
    if (reduced||!previous||!clusterLabels||previous===clusterLabels) return;
    const enter=ref.current?.animate([{opacity:.62},{opacity:1}],
      {duration:180,easing:"cubic-bezier(0.22, 1, 0.36, 1)"});
    return ()=>enter?.cancel();
  },[clusterLabels,reduced]);
  useLayoutEffect(() => {
    const c = ref.current!,
      dpr = window.devicePixelRatio || 1;
    if (c.width !== Math.round(w * dpr)) c.width = Math.round(w * dpr);
    if (c.height !== Math.round(h * dpr)) c.height = Math.round(h * dpr);
    const ctx = c.getContext("2d")!;
    const graph=layer?.kind==="graph"?layer:undefined;
    motion.setTargets(graph,graphHover,layer?.kind==="clusters"?layer.colors:undefined,performance.now(),reduced);
    const px=(point: number)=> (spots[point][1]-cx)*scale+w/2;
    const py=(point: number)=> (spots[point][2]-cy)*scale+h/2;
    let raf=0;
    function draw(time:number) {
      const frame=motion.frame(time);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0,0,w,h);
      if (graph) {
        const paths=new Map<string,{path:Path2D;color:string;opacity:number}>();
        for (const line of frame.lines) {
          const opacity=Math.round(line.alpha*100)/100;
          const key=`${line.color}:${opacity}`;
          let group=paths.get(key);
          if (!group) { group={path:new Path2D(),color:line.color,opacity}; paths.set(key,group); }
          const x=px(line.from), y=py(line.from);
          group.path.moveTo(x,y);
          group.path.lineTo(x+(px(line.to)-x)*line.length,y+(py(line.to)-y)*line.length);
        }
        ctx.lineWidth=graph.edgeWidth??(graph.neighbors?1.5:.85);
        for (const group of paths.values()) {
          ctx.globalAlpha=group.opacity*(graph.edgeOpacity??(graph.neighbors?1:.27));
          ctx.strokeStyle=group.color;
          ctx.stroke(group.path);
        }
      }
      ctx.globalAlpha = layer?.kind === "clusters" ? opacity*.94 : opacity;
      spots.forEach((_, i) => {
        const x=px(i), y=py(i);
        if (x < -radius || x > w + radius || y < -radius || y > h + radius) return;
        if (graph) {
          const point=frame.point(i);
          ctx.globalAlpha=opacity*(selected===i?1:point.alpha);
          ctx.fillStyle=point.color;
        } else if (layer?.kind === "clusters") {
          const label = layer.labels[i];
          ctx.fillStyle = layer.highlighted === null || layer.highlighted === label
            ? frame.clusterColors?.[label] ?? layer.colors[label] : "#dce1e6";
        } else {
          ctx.fillStyle = paint[i];
        }
        ctx.beginPath();
        ctx.arc(x, y, radius, 0, Math.PI * 2);
        ctx.fill();
      });
      if (graph) for (const [id,amount] of frame.hoveredNodes) {
        ctx.globalAlpha=.8*amount;
        ctx.lineWidth=1.35;
        ctx.strokeStyle="#2563eb";
        ctx.beginPath();
        ctx.arc(px(id),py(id),radius+2+amount,0,Math.PI*2);
        ctx.stroke();
      }
      ctx.globalAlpha = 1;
      if (selected !== null) {
        for (const [color, width] of [["#fff",4],["#2563eb",2]] as const) {
          ctx.strokeStyle = color;
          ctx.lineWidth = width;
          ctx.beginPath();
          ctx.arc(px(selected), py(selected), radius + 3, 0, Math.PI * 2);
          ctx.stroke();
        }
      }
      if (frame.moving) raf=requestAnimationFrame(draw);
    }
    draw(performance.now());
    return ()=>cancelAnimationFrame(raf);
  }, [spots, paint, layer, selected, w, h, cx, cy, radius, scale, opacity, graphHover, motion, reduced]);
  useEffect(() => {
    const el = ref.current!;
    function wheel(e: WheelEvent) {
      e.preventDefault();
      setHover(previous => previous?.open ? { ...previous, open: false } : previous);
      const b = el.getBoundingClientRect(),
        dx = e.clientX - b.left - w / 2,
        dy = e.clientY - b.top - h / 2;
      const k = Math.min(
        16,
        Math.max(0.5, view.k * Math.exp(-e.deltaY * 0.0018)),
      );
      onView({
        k,
        x: view.x + (dx / scale) * (1 - view.k / k),
        y: view.y + (dy / scale) * (1 - view.k / k),
      });
    }
    el.addEventListener("wheel", wheel, { passive: false });
    return () => el.removeEventListener("wheel", wheel);
  }, [view, onView, w, h, scale]);
  function hit(x: number, y: number) {
    const px = (x - w / 2) / scale + cx,
      py = (y - h / 2) / scale + cy,
      cell = geometry.step;
    let nearest = -1,
      dist = Math.max(radius, 3) / scale;
    const reach = Math.ceil(dist / cell),
      gx = Math.floor(px / cell),
      gy = Math.floor(py / cell);
    for (let a = -reach; a <= reach; a++)
      for (let b = -reach; b <= reach; b++) {
        for (const i of geometry.cells.get(gx + a + "," + (gy + b)) || []) {
          const p = spots[i],
            d = Math.hypot(px - p[1], py - p[2]);
          if (d <= dist) {
            nearest = i;
            dist = d;
          }
        }
      }
    return nearest;
  }

  function dismissHover() {
    setHover(previous => previous?.open ? { ...previous, open: false } : previous);
  }
  return (
    <div
      ref={host}
      className={"plot-area " + (dark ? "dark-plot" : "light-plot")}
    >
      <canvas
        ref={ref}
        data-feature={feature}
        data-layer={layer?.kind ?? "expression"}
        data-edges={layer?.kind === "graph" ? layer.edges.length : undefined}
        data-selected={selected === null ? undefined : data.spots[selected][0]}
        data-zoom={view.k}
        data-pan={view.x + "," + view.y}
        aria-label={layer?.kind === "graph" ? t("Spatial graph", "空间图")
          : layer?.kind === "clusters"
            ? (coordinates ? t("UMAP clusters", "UMAP 聚类") : t("Spatial clusters", "空间聚类"))
            : t("Spatial expression of ", "空间表达 ") + feature}
        onPointerDown={(e) => {
          if (e.button !== 0) return;
          e.currentTarget.setPointerCapture(e.pointerId);
          drag.current = { x: e.clientX, y: e.clientY, v: view, moved: false };
          dismissHover();
        }}
        onPointerMove={(e) => {
          const d = drag.current;
          if (d) {
            const dx = e.clientX - d.x,
              dy = e.clientY - d.y;
            if (Math.hypot(dx, dy) > 3) d.moved = true;
            if (d.moved)
              onView({ ...d.v, x: d.v.x - dx / scale, y: d.v.y - dy / scale });
            return;
          }
          const b = e.currentTarget.getBoundingClientRect(),
            x = e.clientX - b.left,
            y = e.clientY - b.top,
            i = hit(x, y);
          if (i < 0) dismissHover();
          else setHover({ i, x, y, open: true });
        }}
        onPointerUp={(e) => {
          if (drag.current && !drag.current.moved) {
            const b = e.currentTarget.getBoundingClientRect(),
              i = hit(e.clientX - b.left, e.clientY - b.top);
            if (i >= 0) onSelect?.(i);
            else onClear?.();
          }
          drag.current = null;
        }}
        onPointerCancel={() => {
          drag.current = null;
          dismissHover();
        }}
        onPointerLeave={dismissHover}
      />
      {!coordinates && <div className="axis" aria-hidden="true">
        <i />x<span>y</span>
      </div>}
        <div
          className="tooltip floating-surface"
          role="status"
          data-open={!!hover?.open}
          aria-hidden={!hover?.open}
          style={{
            left: Math.max(3, Math.min(w - 195, (hover?.x ?? 0) + 12)),
            top: Math.max(3, Math.min(h - 66, (hover?.y ?? 0) + 12)),
          }}
        >
          {hover && <><b>{data.spots[hover.i][0]}</b>
          <span>
            {layer?.kind === "clusters" ? t("Cluster ", "簇 ") + (layer.labels[hover.i] + 1)
              : layer?.kind === "graph" ? data.spots[hover.i].slice(1).join(", ")
                : feature + " · X = " + values[hover.i]}
          </span></>}
        </div>
    </div>
  );
}
