import test from "node:test";
import assert from "node:assert/strict";
import {inside,positionVersion} from "../src/spatialSelection.ts";
import {neighborhoodAgreement} from "../src/neighborhood.ts";
import {comparePartitions} from "../src/compareMetrics.ts";

test("rectangle and concave lasso select source coordinates including boundaries",()=>{
  assert.equal(inside([1,2],{kind:"rectangle",points:[[3,4],[1,0]]}),true);
  const outline={kind:"lasso",points:[[0,0],[5,0],[5,2],[2,2],[2,5],[0,5]]};
  assert.equal(inside([1,4],outline),true);
  assert.equal(inside([4,4],outline),false);
  assert.equal(inside([2,4],outline),true);
  assert.notEqual(positionVersion([["a",1,2]]),positionVersion([["a",1,3]]));
});

test("neighbor Jaccard joins permuted IDs and preserves empty or missing definitions",()=>{
  const a={positions:["a","b","c","d","x"],neighbors:[[1,2],[0],[],[1],[]]};
  const b={positions:["d","c","b","a"],neighbors:[[1],[],[3],[2,0]]};
  assert.deepEqual(neighborhoodAgreement(a,b),[1/3,1,null,0,null]);
});

test("overlap and Sankey conservation, Hungarian relabeling and unmatched clusters",()=>{
  const ids=["a","b","c","d","e","f"];
  const metrics=comparePartitions(ids,[0,0,0,1,1,1],[1,1,0,0,0,2],2,3);
  assert.equal(metrics.shared.flat(2).length,ids.length);
  assert.deepEqual(metrics.overlap,[[1,2],[2,0],[0,1]]);
  assert.deepEqual(metrics.difference,[0,0,1,0,0,2]);
});
