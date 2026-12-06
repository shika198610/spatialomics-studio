import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Maximize, Minus, Plus } from "lucide-react";
import type { Modality, Slice } from "./data";
import { useText } from "./i18n";

export type View = { x: number; y: number; k: number };
export const origin: View = { x: 0, y: 0, k: 1 };
export type DisplayScale = "linear" | "log";
export const defaultScales: Record<Modality, DisplayScale> = {
  RNA: "log",
  Protein: "linear",
};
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
export function Plot({
  data,
  mod,
  feature,
  view,
  onView,
  selected = null,
  onSelect,
  size = 1,
  dark = false,
  mode = defaultScales[mod],
}: {
  data: Slice;
  mod: Modality;
  feature: string;
  view: View;
  onView: (v: View) => void;
  selected?: number | null;
  onSelect?: (i: number) => void;
  size?: number;
  dark?: boolean;
  mode?: DisplayScale;
}) {
  const ref = useRef<HTMLCanvasElement>(null),
    host = useRef<HTMLDivElement>(null);
  const t = useText(),
    [box, setBox] = useState([1, 1]),
    [hover, setHover] = useState<{ i: number; x: number; y: number; open: boolean } | null>(
      null,
    );
  const drag = useRef<{ x: number; y: number; v: View; moved: boolean } | null>(
    null,
  );
  const values = data.features[mod][feature];
  const geometry = useMemo(() => {
    const xs = data.spots.map((p) => p[1]),
      ys = data.spots.map((p) => p[2]);
    const x0 = Math.min(...xs),
      x1 = Math.max(...xs),
      y0 = Math.min(...ys),
      y1 = Math.max(...ys);
    const cells = new Map<string, number[]>(),
      step = data.spacing * 2;
    data.spots.forEach((p, i) => {
      const key = Math.floor(p[1] / step) + "," + Math.floor(p[2] / step);
      if (!cells.has(key)) cells.set(key, []);
      cells.get(key)!.push(i);
    });
    return {
      cx: (x0 + x1) / 2,
      cy: (y0 + y1) / 2,
      w: x1 - x0 + data.spacing,
      h: y1 - y0 + data.spacing,
      cells,
      step,
    };
  }, [data]);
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
      setBox([el.clientWidth, el.clientHeight]),
    );
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const [w, h] = box,
    scale = Math.min((w * 0.85) / geometry.w, (h * 0.88) / geometry.h) * view.k;
  const cx = geometry.cx + view.x,
    cy = geometry.cy + view.y;
  const radius = Math.max(0.65, data.spacing * 0.43 * scale * size);
  useLayoutEffect(() => {
    const c = ref.current!,
      dpr = window.devicePixelRatio || 1;
    c.width = Math.round(w * dpr);
    c.height = Math.round(h * dpr);
    const ctx = c.getContext("2d")!;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    data.spots.forEach((p, i) => {
      const x = (p[1] - cx) * scale + w / 2,
        y = (p[2] - cy) * scale + h / 2;
      if (x < -radius || x > w + radius || y < -radius || y > h + radius)
        return;
      ctx.fillStyle = paint[i];
      ctx.beginPath();
      ctx.arc(x, y, radius, 0, Math.PI * 2);
      ctx.fill();
    });
    if (selected !== null) {
      const p = data.spots[selected],
        x = (p[1] - cx) * scale + w / 2,
        y = (p[2] - cy) * scale + h / 2;
      for (const [color, width] of [
        ["#fff", 4],
        ["#2563eb", 2],
      ] as const) {
        ctx.strokeStyle = color;
        ctx.lineWidth = width;
        ctx.beginPath();
        ctx.arc(x, y, radius + 3, 0, Math.PI * 2);
        ctx.stroke();
      }
    }
  }, [data, paint, selected, w, h, cx, cy, radius, scale]);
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
          const p = data.spots[i],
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
        data-zoom={view.k}
        data-pan={view.x + "," + view.y}
        aria-label={t("Spatial expression of ", "空间表达 ") + feature}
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
          }
          drag.current = null;
        }}
        onPointerCancel={() => {
          drag.current = null;
          dismissHover();
        }}
        onPointerLeave={dismissHover}
      />
      <div className="axis" aria-hidden="true">
        <i />x<span>y</span>
      </div>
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
            {feature} · X = {values[hover.i]}
          </span></>}
        </div>
    </div>
  );
}
