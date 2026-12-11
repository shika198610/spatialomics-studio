import {useMemo,useState} from "react";
import type {Grouping} from "./analysisApi";
import {useText} from "./i18n";
import {comparePartitions} from "./compareMetrics";
import {ScientificChart,Activate} from "./ScientificChart";
import {swatch,useVisuals} from "./visualSettings";
import {saveCsv} from "./exportFiles";
import {ExportButton,figureSvg,xml} from "./PublicationExport";
import type {Slice} from "./data";
import type {View} from "./Plot";

type Props={groups:Grouping[];positions:string[];dataset:string;name:(group:Grouping)=>string;
  color:(group:Grouping,index:number)=>string;marked:ReadonlySet<string>;onMark:(ids:string[])=>void};
export type ComparisonView="spatial"|"umap"|"overlap"|"sankey"|"difference"|"composition";

export function usePartitions(positions:string[],groups:Grouping[],pair:readonly [number,number]){
  const a=groups[pair[0]],b=groups[pair[1]];
  return useMemo(()=>a&&b?comparePartitions(positions,a.labels,b.labels,a.sizes.length,b.sizes.length):undefined,[a,b,positions]);
}

export function OverlapChart({groups,positions,dataset,name,onMark,pair}:Props&{pair:readonly [number,number]}){
  const t=useText(),{settings}=useVisuals(),[normalize,setNormalize]=useState("count");
  const metrics=usePartitions(positions,groups,pair);
  const a=groups[pair[0]],b=groups[pair[1]];
  if(!metrics||!a||!b)return null;
  const peak=Math.max(1,...metrics.shared.flatMap(row=>row.map(ids=>ids.length)));
  const step=Math.min(51,Math.floor(600/b.sizes.length)),row=Math.min(43,Math.floor(395/a.sizes.length));
  const factor=(aIndex:number,bIndex:number,length:number)=>length/(
    (normalize==="row"?a.sizes[aIndex]:normalize==="column"?b.sizes[bIndex]:peak)||1);
  const labels=normalize==="count"?t("Shared counts","共享位点数"):normalize==="row"?t("Row proportion","行归一化"):t("Column proportion","列归一化");
  return <ScientificChart title={t("Cluster overlap heatmap","聚类重合热图")} width={step*b.sizes.length+108} height={row*a.sizes.length+118}
    description={name(a)+" → "+name(b)+" · "+labels+" · "+t("Outlined cells are Hungarian matches.","描边单元格为匈牙利算法配对。")}
    actions={<><select aria-label={t("Overlap normalization","重合归一方式")} value={normalize} onChange={e=>setNormalize(e.target.value)}>
      <option value="count">{t("Counts","计数")}</option><option value="row">{t("By row","按行")}</option><option value="column">{t("By column","按列")}</option>
    </select><button className="text-link" onClick={()=>saveCsv(dataset+"-overlap",["dataset","left_result","right_result","left_cluster","right_cluster","shared","row_share","column_share","matched"],
      metrics.shared.flatMap((items,i)=>items.map((ids,j)=>[dataset,name(a),name(b),i+1,j+1,ids.length,ids.length/(a.sizes[i]||1),
        ids.length/(b.sizes[j]||1),+((metrics.matches[j]===i))])))}>CSV</button></>}>
    {a.sizes.map((_,i)=><text key={i} x="22" y={55+row*(i+.6)} fontSize="13" fill="inherit">{i+1}</text>)}
    {b.sizes.map((_,i)=><text key={i} x={49+step*(i+.5)} y="44" textAnchor="middle" fontSize="13" fill="inherit">{i+1}</text>)}
    {metrics.shared.flatMap((items,i)=>items.map((ids,j)=>{
      const matched=metrics.matches[j]===i,value=factor(i,j,ids.length);
      const label=normalize==="count"?ids.length.toString():(value*100).toFixed(1)+"%";
      return <Activate key={i+":"+j} action={()=>onMark(ids)} label={`${i+1} × ${j+1} · ${ids.length} · ${labels} ${label}`}>
        <rect x={49+j*step} y={55+i*row} width={step-2} height={row-2} rx="2" fill={swatch(settings.ramp,value)}
          stroke={matched?"#45b4ff":"transparent"} strokeWidth="2"/>
        {step>=31&&<text x={49+(j+.5)*step} y={55+(i+.58)*row} textAnchor="middle" fontSize="11" fill={value>.55?"#101114":"#fff"}>{label}</text>}
      </Activate>;
    }))}
    <g data-legend=""><text x="49" y={row*a.sizes.length+84} fontSize="12" fill="inherit">0</text>
      {Array.from({length:41},(_,i)=><rect key={i} x={70+i*3} y={row*a.sizes.length+75} width="3.1" height="8" fill={swatch(settings.ramp,i/40)}/>)}
      <text x="201" y={row*a.sizes.length+84} fontSize="12" fill="inherit">{normalize==="count"?peak:"100%"}</text></g>
  </ScientificChart>;
}

export function SankeyChart({groups,positions,name,color,marked,onMark}:Props){
  const t=useText(),[pinned,setPinned]=useState<[number,number]|null>(null);
  const width=850,height=490,top=50,gap=5,visible=groups.slice(0,3);
  if(visible.length<2)return null;
  const unit=(height-top-28-gap*(Math.max(...visible.map(group=>group.sizes.length))-1))/positions.length;
  const locations=visible.map(group=>{
    let current=top;
    return group.sizes.map(size=>{const value=current;current+=size*unit+gap;return value;});
  });
  const pos=(column:number)=>95+column*(width-190)/(visible.length-1);
  return <ScientificChart title={t("Cluster correspondence","聚类关系桑基图")} width={width} height={height}
    description={t("Ribbon width represents shared positions. Relationships compare partitions of the same tissue section.",
      "连带宽度为共享位点数。关系表示同一切片不同划分的重合。")}>
    {visible.slice(0,-1).flatMap((group,column)=>{
      const next=visible[column+1],out=[...locations[column]],incoming=[...locations[column+1]];
      const {shared}=comparePartitions(positions,group.labels,next.labels,group.sizes.length,next.sizes.length);
      return shared.flatMap((items,i)=>items.map((ids,j)=>{
        if(!ids.length)return null;
        const thickness=unit*ids.length,A=out[i]+thickness/2,B=incoming[j]+thickness/2;
        out[i]+=thickness;incoming[j]+=thickness;
        const l=pos(column)+9,r=pos(column+1)-9,mid=(l+r)/2;
        const related=!pinned||(pinned[0]===column&&pinned[1]===i)||(pinned[0]===column+1&&pinned[1]===j);
        const chosen=marked.size&&ids.some(id=>marked.has(id));
        return <Activate key={`${column}:${i}:${j}`} label={`${name(group)} ${i+1} → ${name(next)} ${j+1} · ${ids.length} · ${(ids.length/group.sizes[i]*100).toFixed(1)}% / ${(ids.length/next.sizes[j]*100).toFixed(1)}%`}
          action={()=>{setPinned(null);onMark(ids);}}>
          <path d={`M${l},${A} C${mid},${A} ${mid},${B} ${r},${B}`} fill="none" stroke={color(group,i)}
            strokeWidth={thickness} opacity={chosen?.8:related?.35:.075}/>
        </Activate>;
      }));
    })}
    {visible.map((group,column)=><g key={group.modality}>
      <text x={pos(column)} y="25" textAnchor="middle" fill="inherit" fontWeight="600" fontSize="16">{name(group)}</text>
      {group.sizes.map((size,index)=><Activate key={index} label={name(group)+" · "+(index+1)+" · "+size}
        action={()=>{const repeated=pinned?.[0]===column&&pinned[1]===index;setPinned(repeated?null:[column,index]);
          onMark(repeated?[]:positions.filter((_,row)=>group.labels[row]===index));}}>
        <rect x={pos(column)-9} y={locations[column][index]} width="18" height={size*unit} rx="2" fill={color(group,index)}/>
        <text x={pos(column)+(column===0?-17:17)} y={locations[column][index]+Math.max(9,size*unit/2+4)} fontSize="11" fill="inherit"
          textAnchor={column===0?"end":"start"}>{index+1}</text>
      </Activate>)}
    </g>)}
  </ScientificChart>;
}

export function CompositionChart({groups,positions,name,color,onMark}:Props){
  const t=useText(),[percent,setPercent]=useState(groups.length>1);
  const width=720,step=56,height=percent?Math.max(165,groups.length*step+65):330;
  const max=Math.max(1,...groups.flatMap(result=>result.sizes));
  return <ScientificChart title={t("Cluster composition","聚类组成")} width={width} height={height}
    actions={<label className="analysis-check"><input type="checkbox" checked={percent} onChange={e=>setPercent(e.target.checked)}/>{t("Percent stacked","百分比堆叠")}</label>}
    description={t("Select a segment or bar to highlight its positions.","选择柱形或区段以高亮所含位点。")}>
    {groups.map((group,k)=>{
      let total=0;
      const band=(width-100)/group.sizes.length,bar=band/Math.max(1,groups.length);
      return <g key={group.modality}>
        {percent&&<text x="14" y={41+k*step} fontSize="12" fill="inherit">{name(group)}</text>}
        {group.sizes.map((size,i)=>{
          const share=size/positions.length;
          const x=percent?115+total*580:65+i*band+k*bar,y=percent?25+k*step:height-45-size/max*225;
          total+=share;
          return <Activate key={i} label={name(group)+` · ${i+1} · ${size} · ${(share*100).toFixed(1)}%`}
            action={()=>onMark(positions.filter((_,j)=>group.labels[j]===i))}>
            <rect x={x} y={y} width={percent?share*580:bar-3} height={percent?26:size/max*225} rx="2" fill={color(group,i)}/>
            {!percent&&k===0&&<text x={x+bar/2} y={height-25} fontSize="11" textAnchor="middle" fill="inherit">{i+1}</text>}
          </Activate>;
        })}
      </g>;
    })}
    {!percent&&<text x="10" y="70" data-axis="" fontSize="11" fill="inherit">{max}</text>}
  </ScientificChart>;
}

export function ComparePublication({groups,name,color,data,view,settings}:{groups:Grouping[];name:Props["name"];
  color:Props["color"];data:Slice;view:View;settings:{pointSize:number;opacity:number};}){
  const t=useText();
  const xs=data.spots.map(spot=>spot[1]),ys=data.spots.map(spot=>spot[2]);
  const loX=Math.min(...xs),hiX=Math.max(...xs),loY=Math.min(...ys),hiY=Math.max(...ys);
  const title=t("Spatial cluster comparison","空间聚类比较");
  return <ExportButton name={title} figure={options=>{
    const columns=groups.length,span=options.width/columns,top=options.title?options.font*3:options.font;
    const viewport=options.height-top-options.font*(options.legend?2:1);
    const zoom=options.full?1:view.k,tx=options.full?0:view.x,ty=options.full?0:view.y;
    const scale=Math.min(span*.86/(hiX-loX+data.spacing),viewport*.85/(hiY-loY+data.spacing))*zoom;
    const radius=Math.max(1,Math.min(5,scale*data.spacing*.42))*settings.pointSize*options.size;
    const items=groups.map((group,column)=>{
      const x=(column+.5)*span,y=top+viewport/2;
      const circles=data.spots.map(([,sx,sy],i)=>`<circle cx="${(x+(sx-(hiX+loX)/2-tx)*scale).toFixed(2)}" cy="${(y+(sy-(hiY+loY)/2-ty)*scale).toFixed(2)}" r="${radius.toFixed(2)}" fill="${color(group,group.labels[i])}"/>`).join("");
      const legend=group.sizes.map((_,i)=>{
        const at=column*span+12+i*(span-24)/group.sizes.length;
        return `<circle cx="${at}" cy="${options.height-options.font}" r="4" fill="${color(group,i)}"/><text x="${at+6}" y="${options.height-options.font+3}" font-size="${Math.min(options.font*.65,span/group.sizes.length*.6)}">${i+1}</text>`;
      }).join("");
      return `<defs><clipPath id="compare-${column}"><rect x="${column*span}" y="${top}" width="${span}" height="${viewport}"/></clipPath></defs>`+
        (options.title?`<text x="${x}" y="${top*.75}" text-anchor="middle" font-weight="600">${xml(name(group))}</text>`:"")+
        `<g clip-path="url(#compare-${column})" opacity="${options.opacity/100*settings.opacity}">${circles}</g>`+
        (options.axes?`<text x="${column*span+10}" y="${top+viewport-8}" font-size="${options.font*.5}">x → · y ↓</text>`:"")+
        (options.legend?legend:"");
    });
    return figureSvg(options,items.join(""));
  }}/>;
}
