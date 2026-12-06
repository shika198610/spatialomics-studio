import assert from "node:assert/strict";
import test from "node:test";
import { alignClusters } from "../src/clusterAlignment.ts";

test("aligns by spot ID, maximizes overlap, and preserves original labels",()=>{
  const ids=Array.from({length:19},(_,i)=>`spot-${i}`);
  const reference={positions:ids,labels:[...Array(13).fill(0),...Array(6).fill(1)],count:2};
  const labels=[...Array(7).fill(0),...Array(6).fill(1),...Array(6).fill(0)];
  const candidate={positions:[...ids].reverse(),labels:[...labels].reverse(),count:2};
  const result=alignClusters(reference,candidate);
  assert.deepEqual(result.overlap,[[7,6],[6,0]]);
  assert.deepEqual(result.matches,[1,0]);
  assert.deepEqual(candidate.labels,[...labels].reverse());
});

test("handles rectangular partitions, zero overlap, and disjoint positions",()=>{
  const reference={positions:["a","b","c","d"],labels:[0,0,1,1],count:2};
  const candidate={positions:["a","b","c","d","elsewhere"],labels:[0,0,1,2,3],count:4};
  const result=alignClusters(reference,candidate);
  assert.deepEqual(result.overlap,[[2,0],[0,1],[0,1],[0,0]]);
  assert.equal(result.matches[0],0);
  assert.equal(result.matches[3],null);
  assert.equal(result.matches.filter(id=>id===1).length,1);
  assert.deepEqual(alignClusters(candidate,reference).matches.filter(id=>id!==null).length,2);
  assert.deepEqual(alignClusters(reference,{positions:["other"],labels:[0],count:1}).matches,[null]);
});

test("max overlap matches an exhaustive search on small synthetic matrices",()=>{
  function optimum(matrix,row=0,used=new Set()) {
    if (row===matrix.length) return 0;
    const options=[optimum(matrix,row+1,used)];
    matrix[row].forEach((value,column)=>{
      if (!used.has(column)) options.push(value+optimum(matrix,row+1,new Set([...used,column])));
    });
    return Math.max(...options);
  }
  for (let rows=1;rows<=5;rows++) for (let columns=1;columns<=5;columns++) {
    const matrix=Array.from({length:rows},(_,i)=>Array.from({length:columns},(_,j)=>(i*13+j*5+i*j)%7));
    const positions=[], ref=[], candidate=[];
    matrix.forEach((row,i)=>row.forEach((count,j)=>{
      for (let n=0;n<count;n++) { positions.push(`${i}:${j}:${n}`); ref.push(j); candidate.push(i); }
    }));
    const {matches}=alignClusters({positions,labels:ref,count:columns},{positions,labels:candidate,count:rows});
    const total=matches.reduce((sum,column,row)=>sum+(column===null?0:matrix[row][column]),0);
    assert.equal(total,optimum(matrix));
  }
});
