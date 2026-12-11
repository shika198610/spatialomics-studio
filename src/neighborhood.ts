type Neighbors = {positions:readonly string[];neighbors:readonly (readonly number[])[]};

export function neighborhoodAgreement(a:Neighbors,b:Neighbors){
  const lookup=new Map(b.positions.map((id,row)=>[id,row]));
  return a.positions.map((id,row)=>{
    const other=lookup.get(id);
    if(other===undefined||!a.neighbors[row]||!b.neighbors[other]) return null;
    const left=new Set(a.neighbors[row].map(i=>a.positions[i]).filter(Boolean));
    const right=new Set(b.neighbors[other].map(i=>b.positions[i]).filter(Boolean));
    let shared=0;
    for(const i of left) if(right.has(i)) shared++;
    const union=left.size+right.size-shared;
    return union?shared/union:null;
  });
}

export type AgreementRange = "fixed" | "data" | "manual" | "quantile";

export function agreementScale(values: readonly (number|null)[], mode: AgreementRange, manual: readonly [number,number]) {
  const sorted = values.filter(value => value !== null).sort((a,b) => a-b);
  const lo = mode === "manual" ? manual[0] : mode === "data" && sorted.length ? sorted[0] : 0;
  const hi = mode === "manual" ? manual[1] : mode === "data" && sorted.length ? sorted.at(-1)! : 1;
  const ranks = new Map<number, number>();
  if (mode === "quantile") {
    for (let start = 0; start < sorted.length;) {
      let end = start + 1;
      while (end < sorted.length && sorted[end] === sorted[start]) end++;
      ranks.set(sorted[start], (start+end)/(2*sorted.length));
      start = end;
    }
  }
  return {lo, hi, colorValues: values.map(value => value === null ? null :
    mode === "quantile" ? ranks.get(value)! : hi === lo ? .5 : Math.max(0,Math.min(1,(value-lo)/(hi-lo))))};
}
