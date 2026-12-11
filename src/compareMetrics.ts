import {alignClusters} from "./clusterAlignment.ts";

export function comparePartitions(ids:readonly string[],left:readonly number[],right:readonly number[],a:number,b:number){
  const partition=(labels:readonly number[],count:number)=>({positions:ids,labels,count});
  const alignment=alignClusters(partition(left,a),partition(right,b));
  const shared=Array.from({length:a},()=>Array.from({length:b},()=>[] as string[]));
  const difference=ids.map((id,i)=>{
    const l=left[i],r=right[i],match=alignment.matches[r];
    shared[l][r].push(id);
    return match===null?2:match===l?0:1;
  });
  return {...alignment,shared,difference};
}
