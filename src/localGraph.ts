import type {GraphResult} from "./analysisApi";
import type {GraphTone} from "./plotMotion";

export const MAX_LOCAL_NODES = 80;
type Point = [number, number];
type LocalEdge = {from: number; to: number; tone: GraphTone; distanceA?: number; distanceB?: number};

export function localSubgraph(a: GraphResult, b: GraphResult | undefined, root: number, secondOrder: boolean) {
  const graphs = b ? [a, b] : [a];
  const outgoing = (node: number) => graphs.flatMap(graph => graph.neighbors[node] ?? []);
  const first = [...new Set(outgoing(root))].filter(node => node !== root);
  const candidates = new Set([root, ...first]);
  if (secondOrder) {
    // Breadth first, round-robin by neighbor rank across both graphs and all first-hop parents.
    const rows = first.flatMap(node => graphs.map(graph => graph.neighbors[node] ?? []));
    const ranks = Math.max(0, ...rows.map(row => row.length));
    for (let rank = 0; rank < ranks; rank++) {
      for (const row of rows) if (row[rank] !== undefined) candidates.add(row[rank]);
    }
  }
  const nodes = [...candidates].slice(0, MAX_LOCAL_NODES);
  const included = new Set(nodes);
  const edges = new Map<string, LocalEdge>();
  for (const [side, graph] of graphs.entries()) {
    for (const from of nodes) {
      for (const [rank, to] of (graph.neighbors[from] ?? []).entries()) {
        if (!included.has(to) || from === to) continue;
        const key = `${from}:${to}`;
        const distance = graph.distances[from]?.[rank];
        const prior = edges.get(key);
        if (prior) {
          prior.tone = "shared";
          prior.distanceB = distance;
        } else {
          edges.set(key, side === 0 ? {from, to, tone: "a", distanceA: distance} : {from, to, tone: "b", distanceB: distance});
        }
      }
    }
  }
  return {nodes, first: new Set(first), edges: [...edges.values()], omitted: candidates.size - nodes.length};
}

export function localLayout(subgraph: ReturnType<typeof localSubgraph>, mode: "force" | "radial", previous?: Map<number, Point>) {
  const [root, ...others] = subgraph.nodes;
  const points = new Map<number, Point>([[root, [0, 0]]]);
  for (const ring of [true, false]) {
    const nodes = others.filter(node => subgraph.first.has(node) === ring).sort((a, b) => a - b);
    for (const [index, node] of nodes.entries()) {
      const angle = 2 * Math.PI * index / nodes.length - Math.PI / 2;
      const radius = ring ? 114 : 178;
      const old = previous?.get(node);
      points.set(node, mode === "force" && old && Math.hypot(...old) > 1 ? [...old] : [radius * Math.cos(angle), radius * Math.sin(angle)]);
    }
  }
  if (mode === "radial") return points;
  const nodes = subgraph.nodes;
  const links = new Map(subgraph.edges.map(({from, to}) => [`${Math.min(from,to)}:${Math.max(from,to)}`, [from,to] as const]));
  for (let iteration = 0; iteration < 46; iteration++) {
    const forces = new Map(nodes.map(node => [node, [0, 0] as Point]));
    const push = (a: number, b: number, x: number, y: number) => {
      const f = forces.get(a)!, g = forces.get(b)!;
      f[0] += x; f[1] += y; g[0] -= x; g[1] -= y;
    };
    for (const [i, a] of nodes.entries()) {
      const [ax, ay] = points.get(a)!;
      for (let j = i + 1; j < nodes.length; j++) {
        const b = nodes[j], [bx, by] = points.get(b)!;
        const dx = ax-bx || .01, dy = ay-by;
        const d = Math.max(5, Math.hypot(dx, dy));
        const force = 2700 / (d*d*d);
        push(a, b, dx*force, dy*force);
      }
    }
    for (const [a,b] of links.values()) {
      const [ax,ay] = points.get(a)!, [bx,by] = points.get(b)!;
      const dx = bx-ax, dy = by-ay;
      const force = .033 * (1 - 55/Math.max(1,Math.hypot(dx,dy)));
      push(a,b,dx*force,dy*force);
    }
    const step = 1 - iteration / 63;
    for (const node of others) {
      const [x,y] = points.get(node)!, [fx,fy] = forces.get(node)!;
      const anchor = previous?.get(node);
      const ax = anchor ? (anchor[0]-x)*.035 : 0, ay = anchor ? (anchor[1]-y)*.035 : 0;
      points.set(node,[Math.max(-265,Math.min(265,x+step*(fx-x*.005+ax))),
        Math.max(-174,Math.min(174,y+step*(fy-y*.005+ay)))]);
    }
  }
  return points;
}
