import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Maximize, Minus, Plus } from "lucide-react";
import { createPlotMotion,graphTones,type GraphLayer } from "./plotMotion";
import type { Modality, Slice } from "./data";
import { useText } from "./i18n";
import {colorTables,gradient,useVisuals,type Ramp} from "./visualSettings";
import {ExportButton,figureInk,figureSvg,xml,type Figure} from "./PublicationExport";
import {useRoi} from "./ROI";
import type {Boundary, Point} from "./spatialSelection";
import {guideAction} from "./Guide";
import {pickNearby,pickingRadius} from "./pointPicking";

export type View = { x: number; y: number; k: number };
export const origin: View = { x: 0, y: 0, k: 1 };
export type DisplayScale = "linear" | "log";
export const displayValue = (x: number, mode: DisplayScale) =>
  mode === "log" ? Math.log1p(x) : x;
export const ramp=gradient("Viridis");
export function Legend({
  values,
  mode,
  range,
}: {
  values: number[];
  mode: DisplayScale;
  range?:[number,number];
}) {
  const {settings}=useVisuals();
  const t = useText(),
    [lo, hi] = useMemo(
      () => [Math.min(...values), Math.max(...values)],
      [values],
    );
  if(!settings.legend)return null;
  const bounds=range??[displayValue(lo,mode),displayValue(hi,mode)];
  return (
    <div className="legend">
      <span>
        {t("Display level", "显示值")} · {mode === "log" ? "ln(1+X)" : "X"} {range&&t(" · clipped"," · 色阶截断")}
      </span>
      <div>
        <small>{Number(bounds[0].toPrecision(4))}</small>
        <i style={{ background: gradient(settings.ramp) }} />
        <small>{Number(bounds[1].toPrecision(4))}</small>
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
    <div className="plot-tools" data-guide="zoom">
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
            onClick={() =>{
              onView(
                factor
                  ? {
                      ...view,
                      k: Math.max(0.5, Math.min(16, view.k * Number(factor))),
                    }
                  : origin,
              );
              if(factor)guideAction("zoom");
            }}
          >
            <I size={15} />
          </button>
        );
      })}
    </div>
  );
}
export type MetricLayer = {
  kind:"metric"; values:(number|null)[]; lo:number; hi:number; title:string;
  categories?:readonly string[]; categoryColors?:readonly string[];
  colorValues?: (number|null)[]; scaleLabel?:string; legendEnds?: [string,string];
  ramp?:Ramp;
};
export type PlotLayer =
  | GraphLayer
  | MetricLayer
  | { kind: "clusters"; labels: number[]; colors: readonly string[]; highlighted: number | null;
      coordinates?: [number, number][] };

const agreementEdgeHalo="#f8fafc";
const agreementEdgeOpacity=(opacity:number)=>1-(1-opacity)**1.65;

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
  graphOverlay,
  valueOverride,
  viewTitle,
  emphasized,
  range,
  exportable=true,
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
  graphOverlay?: GraphLayer;
  valueOverride?:number[];
  viewTitle?:string;
  emphasized?:ReadonlySet<string>;
  range?:[number,number];
  exportable?:boolean;
}) {
  const ref = useRef<HTMLCanvasElement>(null),
    host = useRef<HTMLDivElement>(null);
  const [motion] = useState(createPlotMotion);
  const roi=useRoi();
  const {settings}=useVisuals();
  const colors=colorTables[(layer?.kind==="metric"?layer.ramp:undefined)??settings.ramp];
  const [drawn,setDrawn]=useState<Boundary>();
  const drawing=useRef<Boundary|null>(null);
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
  const candidate=useRef<number>(undefined);
  const [dragging,setDragging]=useState(false);
  const drag = useRef<{ x: number; y: number; v: View; moved: boolean; pan:boolean } | null>(
    null,
  );
  const values = valueOverride??data.features[mod][feature];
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
    if(layer?.kind==="graph"||layer?.kind==="clusters")return [];
    if(layer?.kind==="metric") {
      const {lo,hi,colorValues,categoryColors}=layer;
      return layer.values.map((value,i)=>value===null?"#a5a8af":
        categoryColors?.[value]??colors[Math.round((colorValues?.[i]??Math.max(0,Math.min(1,(value-lo)/(hi-lo||1))))*255)]);
    }
    const transformed = values.map((v) => displayValue(v, mode)),
      lo = range?.[0]??Math.min(...transformed),
      hi = range?.[1]??Math.max(...transformed);
    return transformed.map(
      (v) => colors[Math.round(Math.min(1,Math.max(0,(v-lo)/(hi-lo||1)))*255)],
    );
  }, [values, mode, layer, colors, range]);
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
  const graph=layer?.kind==="graph"?layer:graphOverlay;
  const metric=layer?.kind==="metric";
  const radius = layer?.kind === "clusters" ? 2.1 * size
    : layer?.kind === "graph" ? Math.max(.65,Math.min(4.6,geometry.spacing*.24*scale)*size)
    : Math.max(0.65, Math.min(13,geometry.spacing * 0.43 * scale * size));
  const selectedIds=roi?.selected;
  const canvasTool=roi?.temporaryPan||roi?.tool==="pan"?"pan":coordinates?"select":roi?.tool??"select";
  const canDraw=!coordinates&&!dark&&roi&&(canvasTool==="rectangle"||canvasTool==="lasso");
  const pixel=(point:Point)=>[(point[0]-cx)*scale+w/2,(point[1]-cy)*scale+h/2] as const;
  const toWorld=(event:{clientX:number;clientY:number;currentTarget:HTMLCanvasElement}):Point=>{
    const rect=event.currentTarget.getBoundingClientRect();
    return [(event.clientX-rect.left-w/2)/scale+cx,(event.clientY-rect.top-h/2)/scale+cy];
  };
  const graphHover=graph && hover?.open ? hover.i : null;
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
    motion.setTargets(graph,graphHover,layer?.kind==="clusters"?layer.colors:undefined,performance.now(),reduced);
    const px=(point: number)=> (spots[point][1]-cx)*scale+w/2;
    const py=(point: number)=> (spots[point][2]-cy)*scale+h/2;
    let raf=0;
    function draw(time:number) {
      const frame=motion.frame(time);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0,0,w,h);
      function drawEdges(local:boolean) {
        const paths=new Map<string,{path:Path2D;color:string;opacity:number}>();
        for (const line of frame.lines) {
          if (line.local!==local) continue;
          const opacity=Math.round(line.alpha*100)/100;
          const key=`${line.color}:${opacity}`;
          let group=paths.get(key);
          if (!group) { group={path:new Path2D(),color:line.color,opacity}; paths.set(key,group); }
          const x=px(line.from), y=py(line.from);
          group.path.moveTo(x,y);
          group.path.lineTo(x+(px(line.to)-x)*line.length,y+(py(line.to)-y)*line.length);
        }
        const width=local?(graph?.edgeWidth??1.7):Math.min(.9,graph?.edgeWidth??.85);
        const opacity=graph?.edgeOpacity??.55;
        ctx.lineCap="round";
        if (local&&metric) {
          ctx.strokeStyle=agreementEdgeHalo;
          ctx.lineWidth=width+2;
          for (const group of paths.values()) {
            ctx.globalAlpha=group.opacity*Math.min(1,opacity*1.6);
            ctx.stroke(group.path);
          }
        }
        ctx.lineWidth=width;
        for (const group of paths.values()) {
          ctx.globalAlpha=group.opacity*(local&&metric?agreementEdgeOpacity(opacity):opacity)*(local?1:.42);
          ctx.strokeStyle=group.color;
          ctx.stroke(group.path);
        }
      }
      drawEdges(false);
      ctx.globalAlpha = layer?.kind === "clusters" ? opacity*.94 : opacity;
      spots.forEach((_, i) => {
        const x=px(i), y=py(i);
        if (x < -radius || x > w + radius || y < -radius || y > h + radius) return;
        if (graph&&!metric) {
          const point=frame.point(i);
          ctx.globalAlpha=opacity*(selected===i?1:point.alpha);
          ctx.fillStyle=point.color;
        } else if (layer?.kind === "clusters") {
          const label = layer.labels[i];
          ctx.globalAlpha=opacity*.94;
          ctx.fillStyle = layer.highlighted === null || layer.highlighted === label
            ? frame.clusterColors?.[label] ?? layer.colors[label] : "#dce1e6";
        } else {
          ctx.fillStyle = paint[i];
          ctx.globalAlpha=opacity;
        }
        const spot=spots[i][0];
        if(i!==selected&&((selectedIds?.size&&!selectedIds.has(spot))||(emphasized?.size&&!emphasized.has(spot)))) ctx.globalAlpha*=.2;
        ctx.beginPath();
        ctx.arc(x, y, radius, 0, Math.PI * 2);
        ctx.fill();
      });
      drawEdges(true);
      if (graph) {
        const nearby=new Set(frame.lines.filter(line=>line.local).map(line=>line.to));
        for (const id of nearby) {
          const point=frame.point(id);
          if (!point.strength) continue;
          ctx.globalAlpha=opacity*point.strength;
          ctx.fillStyle=point.color;
          ctx.strokeStyle="#f8fafc";
          ctx.lineWidth=1.3;
          ctx.beginPath();
          const markerRadius=Math.max(1.4,Math.min(5.6,geometry.spacing*scale*.27*size));
          ctx.arc(px(id),py(id),markerRadius,0,Math.PI*2);
          ctx.fill();
          ctx.stroke();
        }
      }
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
        const focusRadius=graph?Math.max(2.4,Math.min(6.5,geometry.spacing*scale*.33)):radius+3;
        for (const [color, width] of [["#fff",graph?2.8:4],["#2563eb",graph?1.65:2]] as const) {
          ctx.strokeStyle = color;
          ctx.lineWidth = width;
          ctx.beginPath();
          ctx.arc(px(selected), py(selected),focusRadius, 0, Math.PI * 2);
          ctx.stroke();
        }
      }
      if (frame.moving) raf=requestAnimationFrame(draw);
    }
    draw(performance.now());
    return ()=>cancelAnimationFrame(raf);
  }, [spots, paint, layer, graph, metric, selected, w, h, cx, cy, radius, scale, opacity, graphHover, motion, reduced, selectedIds, emphasized]);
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
      guideAction("zoom");
    }
    el.addEventListener("wheel", wheel, { passive: false });
    return () => el.removeEventListener("wheel", wheel);
  }, [view, onView, w, h, scale]);
  function hit(x:number,y:number,previous?:number){
    if(!onSelect||!scale)return undefined;
    const px=(x-w/2)/scale+cx,py=(y-h/2)/scale+cy,cell=geometry.step;
    const limit=pickingRadius(radius,geometry.spacing*scale,settings.smartPicking);
    const reach=Math.ceil(limit/(scale*cell)),gx=Math.floor(px/cell),gy=Math.floor(py/cell);
    const nearby:number[]=[];
    for(let a=-reach;a<=reach;a++)for(let b=-reach;b<=reach;b++){
      const entries=geometry.cells.get((gx+a)+","+(gy+b));
      if(entries)nearby.push(...entries);
    }
    return pickNearby(nearby,i=>Math.hypot(px-spots[i][1],py-spots[i][2])*scale,Math.max(3,radius),limit,previous);
  }

  function dismissHover() {
    setHover(previous => previous?.open ? { ...previous, open: false } : previous);
  }
  const title=viewTitle??(layer?.kind==="metric"?layer.title:feature);
  const figure:Figure=options=>{
    const vw=options.width,vh=options.height, margin=options.font*(options.title?2.6:1);
    const bottom=options.legend?options.font*3:options.font;
    const camera=options.full?origin:view;
    const fit=Math.min((vw-2*margin)/geometry.w,(vh-margin-bottom)/geometry.h)*camera.k;
    const px=(i:number)=>(spots[i][1]-geometry.cx-camera.x)*fit+vw/2;
    const py=(i:number)=>(spots[i][2]-geometry.cy-camera.y)*fit+(margin+vh-bottom)/2;
    const r=(layer?.kind==="clusters"?Math.max(1,2.1*vw/1000):
      Math.max(1,geometry.spacing*(layer?.kind==="graph"?.24:.43)*fit))*size*options.size;
    let out=`<defs><clipPath id="plotClip"><rect x="0" y="${margin}" width="${vw}" height="${vh-margin-bottom}"/></clipPath></defs><g clip-path="url(#plotClip)">`;
    const graphColor=(index:number,fallback:string)=>{const tone=graph?.tones?.get(index);return tone?graphTones[tone]:fallback;};
    const adjacent=new Set(graph?.neighbors);
    const line=(a:number,b:number,color:string,width:number,alpha:number)=>
      `<line x1="${px(a)}" y1="${py(a)}" x2="${px(b)}" y2="${py(b)}" stroke="${color}" stroke-width="${width}" opacity="${alpha}" stroke-linecap="round"/>`;
    const edgeWidth=graph?.edgeWidth??1,edgeOpacity=graph?.edgeOpacity??.55;
    const edges=graph?.edges.map(([a,b])=>line(a,b,graphColor(b,graph.neighbors?"#0e7490":"#44637c"),
      edgeWidth,metric?agreementEdgeOpacity(edgeOpacity):edgeOpacity)).join("")??"";
    if (!graph?.neighbors) out+=edges;
    out+=spots.map(([id],i)=>{
      const fill=layer?.kind==="clusters"?layer.colors[layer.labels[i]]:graph&&!metric?graphColor(i,adjacent.has(i)?"#0e7490":"#798fa3"):paint[i];
      const fade=(selectedIds?.size&&!selectedIds.has(id))||(emphasized?.size&&!emphasized.has(id))
        ||(layer?.kind==="clusters"&&layer.highlighted!==null&&layer.labels[i]!==layer.highlighted)
        ||(graph?.neighbors&&!metric&&selected!==i&&!adjacent.has(i));
      return `<circle cx="${px(i).toFixed(2)}" cy="${py(i).toFixed(2)}" r="${r.toFixed(2)}" fill="${fill}" opacity="${options.opacity/100*opacity*(fade?.22:1)}"${selected===i?' stroke="#2563eb" stroke-width="2"':""}/>`;
    }).join("");
    if (graph?.neighbors) {
      if(metric)out+=graph.edges.map(([a,b])=>line(a,b,agreementEdgeHalo,edgeWidth+2,Math.min(1,edgeOpacity*1.6))).join("");
      out+=edges;
      out+=[...adjacent].map(i=>`<circle cx="${px(i)}" cy="${py(i)}" r="${Math.min(7,r+1.4)}" fill="${graphColor(i,"#0e7490")}" stroke="#f8fafc"/>`).join("");
    }
    if(!coordinates){
      const shapes=[...(roi?.outlines.map(region=>({shape:region.boundary,color:region.color}))??[]),
        ...(roi?.selection?.boundary?[{shape:roi.selection.boundary,color:"#2563eb"}]:[])];
      for(const {shape,color} of shapes){
        const points=shape.points.map(([x,y])=>[
          (x-geometry.cx-camera.x)*fit+vw/2,(y-geometry.cy-camera.y)*fit+(margin+vh-bottom)/2,
        ]);
        const [first,last]=points;
        if(shape.kind==="rectangle")out+=`<rect x="${Math.min(first[0],last[0])}" y="${Math.min(first[1],last[1])}" width="${Math.abs(first[0]-last[0])}" height="${Math.abs(first[1]-last[1])}" fill="${color}" fill-opacity=".08" stroke="${color}" stroke-dasharray="5 3"/>`;
        else out+=`<polygon points="${points.map(point=>point.join(",")).join(" ")}" fill="${color}" fill-opacity=".08" stroke="${color}" stroke-dasharray="5 3"/>`;
      }
    }
    out+="</g>";
    if(options.title) out+=`<text x="${margin/2}" y="${margin*.65}" font-weight="600">${xml(title)}</text>`;
    if(options.axes&&!coordinates) out+=`<text x="${options.font}" y="${vh-bottom}" font-size="${options.font*.65}">x → · y ↓</text>`;
    if(options.legend){
      const y=vh-options.font*1.3;
      if(layer?.kind==="clusters"){
        const step=(vw-2*options.font)/layer.colors.length;
        out+=layer.colors.map((color,i)=>`<circle cx="${options.font+step*i}" cy="${y-5}" r="5" fill="${color}"/><text x="${options.font+step*i+8}" y="${y}" font-size="${Math.min(options.font,step*.6)}">${i+1}</text>`).join("");
      }else if(layer?.kind==="metric"&&layer.categories){
        out+=layer.categories.map((category,i)=>`<text x="${options.font+vw/3*i}" y="${y}" fill="${layer.categoryColors?.[i]}">${xml(category)}</text>`).join("");
      }else if(layer?.kind!=="graph"){
        const low=layer?.kind==="metric"?layer.lo:range?.[0]??displayValue(Math.min(...values),mode);
        const high=layer?.kind==="metric"?layer.hi:range?.[1]??displayValue(Math.max(...values),mode);
        const step=vw*.5/64,start=vw*.25;
        out+=colors.filter((_,i)=>i%4===0).map((color,i)=>`<rect x="${start+i*step}" y="${y-options.font*.5}" width="${step+.2}" height="${options.font*.55}" fill="${color}"/>`).join("");
        const [left,right]=layer?.kind==="metric"&&layer.legendEnds?layer.legendEnds:[low.toPrecision(4),high.toPrecision(4)];
        out+=`<text x="${start-8}" y="${y}" text-anchor="end">${xml(left)}</text><text x="${vw*.75+8}" y="${y}">${xml(right)}</text>`;
        if(layer?.kind==="metric"&&layer.scaleLabel)out+=`<text x="${vw/2}" y="${y+options.font*.88}" text-anchor="middle" font-size="${options.font*.75}">${xml(layer.scaleLabel)}</text>`;
      }
      if(graph?.tones){
        out+=([["a",t("A only","仅 A")],["shared",t("Shared","共同")],["b",t("B only","仅 B")]] as const)
          .map(([tone,label],i)=>`<text x="${options.font+i*vw*.13}" y="${y-options.font*.85}" fill="${graphTones[tone]}" font-size="${options.font*.68}">${xml(label)}</text>`).join("");
      }
    }
    return figureSvg(options,out);
  };
  const boundaries=coordinates||dark?[]:[...(roi?.outlines.map(region=>({shape:region.boundary,color:region.color}))??[]),
    ...([roi?.selection?.boundary,drawn].flatMap(shape=>shape?[{shape,color:"#2563eb"}]:[]))];
  return (
    <div
      ref={host}
      className={"plot-area " + (dark ? "dark-plot" : "light-plot")+(settings.grid?" with-grid":"")}
    >
      <canvas
        ref={ref}
        data-feature={feature}
        data-layer={layer?.kind ?? "expression"}
        data-edges={graph?.edges.length}
        data-selected={selected === null ? undefined : data.spots[selected][0]}
        data-zoom={view.k}
        data-pan={view.x + "," + view.y}
        data-roi-count={selectedIds?.size??0}
        data-emphasized-count={emphasized?.size??0}
        data-tool={dark?undefined:canvasTool}
        data-dragging={dragging}
        data-candidate={hover?.open?spots[hover.i][0]:undefined}
        aria-label={layer?.kind === "graph" ? t("Spatial graph", "空间图")
          : layer?.kind === "clusters"
            ? (coordinates ? t("UMAP clusters", "UMAP 聚类") : t("Spatial clusters", "空间聚类"))
            : t("Spatial expression of ", "空间表达 ") + feature}
        onPointerDown={(e) => {
          if (e.button !== 0) return;
          e.currentTarget.setPointerCapture(e.pointerId);
          if(canDraw){
            const p=toWorld(e);
            drawing.current={kind:roi.tool as Boundary["kind"],points:roi.tool==="rectangle"?[p,p]:[p]};
            setDrawn(drawing.current);dismissHover();return;
          }
          drag.current = { x: e.clientX, y: e.clientY, v: view, moved: false, pan:canvasTool==="pan" };
          if(canvasTool==="pan")setDragging(true);
          dismissHover();
        }}
        onPointerMove={(e) => {
          if(drawing.current){
            const p=toWorld(e),shape=drawing.current,last=shape.points.at(-1)!;
            if(shape.kind==="lasso"&&Math.hypot(p[0]-last[0],p[1]-last[1])*scale<3) return;
            drawing.current={...shape,points:shape.kind==="rectangle"?[shape.points[0],p]:[...shape.points,p]};
            setDrawn(drawing.current);return;
          }
          const d = drag.current;
          if (d) {
            const dx = e.clientX - d.x,
              dy = e.clientY - d.y;
            if (Math.hypot(dx, dy) > 3) d.moved = true;
            if (d.moved){
              setDragging(true);
              onView({ ...d.v, x: d.v.x - dx / scale, y: d.v.y - dy / scale });
            }
            return;
          }
          const b = e.currentTarget.getBoundingClientRect(),
            x = e.clientX - b.left,
            y = e.clientY - b.top,
            i = canvasTool==="select"?hit(x,y,candidate.current):undefined;
          candidate.current=i;
          if(i===undefined)dismissHover();
          else {
            const [anchorX,anchorY]=pixel([spots[i][1],spots[i][2]]);
            setHover(previous=>previous?.i===i&&previous.open&&previous.x===anchorX&&previous.y===anchorY
              ?previous:{i,x:anchorX,y:anchorY,open:true});
          }
        }}
        onPointerUp={(e) => {
          if(drawing.current){
            const shape=drawing.current;
            if(shape.kind==="rectangle") shape.points=[shape.points[0],toWorld(e)];
            roi?.boundary(shape);drawing.current=null;setDrawn(undefined);return;
          }
          if (drag.current && !drag.current.moved) {
            const b = e.currentTarget.getBoundingClientRect(),
              i = hit(e.clientX - b.left, e.clientY - b.top,candidate.current);
            if(!drag.current.pan){
              if (i !== undefined) onSelect?.(i);
              else onClear?.();
            }
          }
          drag.current = null;
          setDragging(false);
          drawing.current=null;setDrawn(undefined);
        }}
        onPointerCancel={() => {
          drag.current = null;candidate.current=undefined;drawing.current=null;
          setDragging(false);setDrawn(undefined);dismissHover();
        }}
        onPointerLeave={()=>{candidate.current=undefined;dismissHover();}}
      />
      {boundaries.length>0&&<svg className="roi-outline" width={w} height={h} aria-hidden="true">
        {boundaries.map(({shape,color},index)=>{
          const points=shape.points.map(pixel),[first,last]=points;
          return shape.kind==="rectangle"?<rect key={index} x={Math.min(first[0],last[0])} y={Math.min(first[1],last[1])}
            width={Math.abs(first[0]-last[0])} height={Math.abs(first[1]-last[1])} stroke={color} fill={color}/>
            :<polygon key={index} points={points.map(point=>point.join(",")).join(" ")} stroke={color} fill={color}/>;
        })}
      </svg>}
      {exportable&&!dark&&<div className="plot-export"><ExportButton name={title} figure={figure}/></div>}
      {settings.axes&&!coordinates && <div className="axis" aria-hidden="true">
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
                : layer?.kind==="metric"?(layer.values[hover.i]===null?t("Unavailable","不适用"):
                  layer.categories?.[layer.values[hover.i]!]??layer.values[hover.i]!.toFixed(3))
                  : feature + " · X = " + values[hover.i]}
          </span></>}
        </div>
    </div>
  );
}
