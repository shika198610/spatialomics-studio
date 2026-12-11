export type Point = readonly [number,number];
export type Boundary = {kind:"rectangle"|"lasso"; points:Point[]};

export function inside(point:Point, shape:Boundary) {
  const [x,y]=point, points=shape.points;
  if(shape.kind==="rectangle"){
    const [[x1,y1],[x2,y2]]=points;
    return x>=Math.min(x1,x2)&&x<=Math.max(x1,x2)&&y>=Math.min(y1,y2)&&y<=Math.max(y1,y2);
  }
  let included=false;
  for(let i=0,j=points.length-1;i<points.length;j=i++){
    const [ax,ay]=points[j], [bx,by]=points[i];
    if(Math.abs((x-ax)*(by-ay)-(y-ay)*(bx-ax))<1e-8&&x>=Math.min(ax,bx)&&x<=Math.max(ax,bx)&&y>=Math.min(ay,by)&&y<=Math.max(ay,by)) return true;
    if((ay>y)!==(by>y)&&x<(bx-ax)*(y-ay)/(by-ay)+ax) included=!included;
  }
  return included;
}

export function positionVersion(spots:readonly [string,number,number][]) {
  let hash=2166136261;
  for(const spot of spots) for(const character of JSON.stringify(spot)) hash=Math.imul(hash^character.charCodeAt(0),16777619);
  return (hash>>>0).toString(16);
}
