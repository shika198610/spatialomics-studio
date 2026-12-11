import assert from "node:assert/strict";
import {test} from "node:test";
import {agreementScale} from "../src/neighborhood.ts";
import {localSubgraph,localLayout,MAX_LOCAL_NODES} from "../src/localGraph.ts";

const graph=neighbors=>({neighbors,distances:neighbors.map(row=>row.map((_,i)=>i+1))});

test("induced edges preserve their direction, distances, and two-graph membership",()=>{
  const a=graph([[1,2],[0,2],[3],[2]]);
  const b=graph([[1],[2,3],[0],[0]]);
  const local=localSubgraph(a,b,0,false);
  assert.deepEqual(local.nodes,[0,1,2]);
  const links=Object.fromEntries(local.edges.map(edge=>[`${edge.from}:${edge.to}`,edge]));
  assert.deepEqual(Object.keys(links).sort(),["0:1","0:2","1:0","1:2","2:0"]);
  assert.deepEqual(links["0:1"],{from:0,to:1,tone:"shared",distanceA:1,distanceB:1});
  assert.equal(links["1:0"].tone,"a");
  assert.equal(links["2:0"].tone,"b");
  assert.deepEqual(localSubgraph(a,b,0,true).nodes,[0,1,2,3]);
});

test("second-hop display is capped and layouts keep the root and finite coordinates",()=>{
  const neighbors=Array.from({length:121},()=>[]);
  neighbors[0]=[1,2,3,4];
  for(const i of neighbors[0])neighbors[i]=Array.from({length:29},(_,j)=>5+(i-1)*29+j);
  const subgraph=localSubgraph(graph(neighbors),undefined,0,true);
  assert.equal(subgraph.nodes.length,MAX_LOCAL_NODES);
  assert.equal(subgraph.omitted,neighbors.length-MAX_LOCAL_NODES);
  assert.deepEqual(subgraph.nodes.slice(0,5),[0,1,2,3,4]);
  const radial=localLayout(subgraph,"radial");
  const force=localLayout(subgraph,"force",radial);
  assert.deepEqual(force.get(0),[0,0]);
  assert.ok([...force.values()].flat().every(Number.isFinite));
  assert.notDeepEqual(force.get(1),radial.get(1));
});

test("visual mapping preserves raw scores, tied ranks and null values",()=>{
  const values=[.4,null,.1,.1,.3];
  assert.deepEqual(agreementScale(values,"fixed",[0,1]).colorValues,values);
  assert.equal(agreementScale(values,"data",[0,1]).lo,.1);
  assert.deepEqual(agreementScale(values,"manual",[.15,.25]).colorValues,[1,null,0,0,1]);
  assert.deepEqual(agreementScale(values,"quantile",[0,1]).colorValues,[.875,null,.25,.25,.625]);
  assert.deepEqual(agreementScale([0,null,0],"data",[0,1]).colorValues,[.5,null,.5]);
  assert.deepEqual(values,[.4,null,.1,.1,.3]);
});
