export type GraphTone = "a" | "shared" | "b";
export type GraphLayer = {
  kind: "graph";
  edges: readonly [number, number][];
  neighbors?: readonly number[];
  tones?: ReadonlyMap<number, GraphTone>;
  edgeOpacity?: number;
  edgeWidth?: number;
};

export const graphTones = {a:"#a34d1d",shared:"#08766f",b:"#744aa6"};
const graphNeighborColor="#0e7490", graphPointColor="#798fa3";
type RGB = [number,number,number];
type Tween = {from: number; to: number; start: number; duration: number};
type Edge = {from: number; to: number; opacity: Tween; length: Tween; color: string; local: boolean};
type Node = {color: string; emphasis: Tween};
type ClusterColors = {from: readonly RGB[]; to: readonly RGB[]; progress: Tween};
const still=(value: number): Tween=>({from:value,to:value,start:0,duration:0});
const active=(value: Tween, time: number)=>time<value.start+value.duration;

function sample(value: Tween, time: number) {
  if (!active(value,time)) return value.to;
  const fraction=Math.max(0,(time-value.start)/value.duration);
  const eased=1-(1-fraction)**3;
  return value.from+(value.to-value.from)*eased;
}

function retarget(value: Tween, target: number, time: number, duration: number) {
  if (!duration) return still(target);
  return value.to===target?value:{from:sample(value,time),to:target,start:time,duration};
}

function rgb(hex: string): RGB {
  return [parseInt(hex.slice(1,3),16),parseInt(hex.slice(3,5),16),parseInt(hex.slice(5,7),16)];
}

function blend(from: RGB, to: RGB, ratio: number): RGB {
  return [0,1,2].map(i=>Math.round(from[i]+(to[i]-from[i])*ratio)) as RGB;
}

const cssColor=(channels: RGB)=>`rgb(${channels.join(",")})`;
const baseRgb=rgb(graphPointColor), hoverRgb=rgb("#2563eb");

export function createPlotMotion() {
  const edges=new Map<string,Edge>(), nodes=new Map<number,Node>(), hover=new Map<number,Tween>();
  let focus=still(0), graph:GraphLayer|undefined, cluster:ClusterColors|undefined;
  let hovered:number|null=null, colors:readonly string[]|undefined, reduced=false;
  return {
    setTargets(next:GraphLayer|undefined, nextHover:number|null, nextColors:readonly string[]|undefined,
      time:number, reduce:boolean) {
      const policyChanged=reduced!==reduce;
      reduced=reduce;
      if (next!==graph || policyChanged) {
        graph=next;
        const neighbors=new Set(next?.neighbors), visible=new Set<string>();
        focus=retarget(focus,next?.neighbors?1:0,time,reduce?0:210);
        for (const id of neighbors) {
          const previous=nodes.get(id), tone=next?.tones?.get(id);
          nodes.set(id,{color:tone?graphTones[tone]:graphNeighborColor,
            emphasis:retarget(previous?.emphasis??still(0),1,time,reduce?0:210)});
        }
        for (const [id,node] of nodes) if (!neighbors.has(id))
          node.emphasis=retarget(node.emphasis,0,time,reduce?0:210);
        for (const [from,to] of next?.edges??[]) {
          const local=!!next?.neighbors;
          const key=`${local?"local":"overview"}:${from}:${to}`, prior=edges.get(key), tone=next?.tones?.get(to);
          visible.add(key);
          edges.set(key,{from,to,local,color:tone?graphTones[tone]:local?graphNeighborColor:"#44637c",
            opacity:retarget(prior?.opacity??still(0),1,time,reduce?0:245),
            length:retarget(prior?.length??still(next?.neighbors?0:1),1,time,reduce?0:245)});
        }
        for (const [key,edge] of edges) if (!visible.has(key))
          edge.opacity=retarget(edge.opacity,0,time,reduce?0:245);
      }
      if (hovered!==nextHover || policyChanged) {
        hovered=nextHover;
        if (hovered!==null && !hover.has(hovered)) hover.set(hovered,still(0));
        for (const [id,tween] of hover) hover.set(id,retarget(tween,id===hovered?1:0,time,reduce?0:140));
      }
      if (colors!==nextColors || policyChanged) {
        colors=nextColors;
        if (colors) {
          const target=colors.map(rgb), current=cluster;
          const progress=current?sample(current.progress,time):1;
          const from=target.map((color,i)=>current?.to[i]?blend(current.from[i],current.to[i],progress):color);
          cluster={from,to:target,progress:retarget(still(0),1,time,current&&!reduce?180:0)};
        } else cluster=undefined;
      }
    },
    frame(time: number) {
      let moving=active(focus,time);
      const lines=[];
      for (const [key,edge] of edges) {
        const alpha=sample(edge.opacity,time);
        const changing=active(edge.opacity,time)||active(edge.length,time);
        moving ||= changing;
        if (alpha>0) lines.push({from:edge.from,to:edge.to,color:edge.color,local:edge.local,alpha,length:sample(edge.length,time)});
        else if (!changing) edges.delete(key);
      }
      const neighbors=new Map<number,{color:RGB; strength:number}>();
      for (const [key,node] of nodes) {
        const strength=sample(node.emphasis,time), changing=active(node.emphasis,time);
        moving ||= changing;
        if (strength>0) neighbors.set(key,{color:rgb(node.color),strength});
        else if (!changing) nodes.delete(key);
      }
      const hoveredNodes=new Map<number,number>();
      for (const [key,tween] of hover) {
        const strength=sample(tween,time), changing=active(tween,time);
        moving ||= changing;
        if (strength>0) hoveredNodes.set(key,strength);
        else if (!changing) hover.delete(key);
      }
      const dim=sample(focus,time);
      const progress=cluster?sample(cluster.progress,time):1;
      moving ||= !!cluster&&active(cluster.progress,time);
      const clusterColors=cluster?.to.map((color,i)=>cssColor(blend(cluster!.from[i],color,progress)));
      return {lines, hoveredNodes, clusterColors, moving, dim,
        point(id:number) {
          const neighbor=neighbors.get(id), strength=neighbor?.strength??0, glow=hoveredNodes.get(id)??0;
          const base=neighbor?blend(baseRgb,neighbor.color,strength):baseRgb;
          return {color:neighbor||glow?cssColor(glow?blend(base,hoverRgb,glow):base):graphPointColor,
            alpha:1-dim*0.84*(1-Math.max(strength,glow)), strength};
        }};
    },
  };
}
