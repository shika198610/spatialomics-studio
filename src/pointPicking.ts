export function pickingRadius(radius:number,spacing:number,smart:boolean){
  const direct=Math.max(radius,3);
  return smart ? direct+Math.min(6,Math.max(2,spacing*.38)) : direct;
}

export function pickNearby<T>(points:Iterable<T>,distance:(point:T)=>number,direct:number,limit:number,previous?:T){
  let chosen:T|undefined,nearest=limit,prior=Infinity;
  for(const point of points){
    const delta=distance(point);
    if(point===previous)prior=delta;
    if(delta<=nearest){
      chosen=point;
      nearest=delta;
    }
  }
  // A real hit always wins. Stabilize only the soft margin in dense areas.
  return nearest>direct&&prior>direct&&prior<=limit&&prior<=nearest+.65?previous:chosen;
}
