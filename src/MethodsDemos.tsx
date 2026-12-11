import {useEffect,useMemo,useState,type ReactNode} from "react";
import {ArrowUpRight,Pause,Play,RotateCcw,StepForward} from "lucide-react";
import {alignClusters} from "./clusterAlignment";
import {clusterColorById} from "./clusterColors";
import {useText} from "./i18n";
import {NumericParameter} from "./NumericParameter";
import {Activate} from "./ScientificChart";
import {createPlotMotion,graphTones,type GraphLayer,type GraphTone} from "./plotMotion";
import {lessons,type LessonId} from "./guideContent";

type Point=readonly [number,number];
const specimen:readonly Point[]=[[33,82],[70,44],[112,112],[146,72],[201,41],[221,130],[150,152],[48,156]];
const distance=([x,y]:Point,[u,v]:Point)=>Math.hypot(x-u,y-v);
const lessonRoute=(id:Exclude<LessonId,"tour">)=>{
  const route=lessons[id].href;
  return route+(route.includes("?")?"&":"?")+"tutorial="+id;
};

function DemoCard({id,title,lead,formula,action,lesson,reset,children}:{id:string;title:string;lead:string;formula?:ReactNode;
  action:string;lesson:Exclude<LessonId,"tour">;reset?:()=>void;children:ReactNode}){
  const t=useText();
  return <section className="method-demo" id={id}>
    <div className="method-demo-header"><h3>{title}</h3><span>{t("Teaching example","教学示例")}</span></div>
    <p>{lead}</p>
    {children}
    {formula&&<div className="method-equation">{formula}</div>}
    <div className="method-actions">{reset&&<button className="btn secondary" onClick={reset}><RotateCcw size={14}/>{t("Reset","重置")}</button>}
      <a className="method-link text-link" href={lessonRoute(lesson)}>{action}<ArrowUpRight size={14} aria-hidden="true"/></a></div>
  </section>;
}

function TeachingGraph({points,root,select,layer,label}:{
  points:readonly Point[];root:number|null;select?:(node:number|null)=>void;layer?:GraphLayer;label:string;
}){
  const [motion]=useState(createPlotMotion),[hover,setHover]=useState<number|null>(null);
  const [frame,setFrame]=useState(()=>motion.frame(0));
  useEffect(()=>{
    const preference=matchMedia("(prefers-reduced-motion: reduce)");
    let animation=0;
    const draw=(now:number)=>{
      const next=motion.frame(now);setFrame(next);
      if(next.moving)animation=requestAnimationFrame(draw);
    };
    const update=()=>{
      cancelAnimationFrame(animation);
      const now=performance.now();
      motion.setTargets(layer,hover,undefined,now,preference.matches);
      draw(now);
    };
    update();preference.addEventListener("change",update);
    return ()=>{cancelAnimationFrame(animation);preference.removeEventListener("change",update);};
  },[layer,hover,motion]);
  return <svg className="method-diagram" viewBox="0 0 252 186" role="group" aria-label={label}>
    <rect width="252" height="186" fill="transparent" onClick={()=>select?.(null)}/>
    {frame.lines.map(edge=>{
      const [x,y]=points[edge.from],[u,v]=points[edge.to];
      return <line data-demo-edge="" key={edge.from+":"+edge.to} x1={x} y1={y}
        x2={x+edge.length*(u-x)} y2={y+edge.length*(v-y)} stroke={edge.color} strokeWidth="2" opacity={edge.alpha}/>;
    })}
    {points.map(([x,y],i)=>{
      const point=frame.point(i),focused=root===i,glow=frame.hoveredNodes.get(i)??0;
      const node=<><circle cx={x} cy={y} r={9+glow*3} fill="none" stroke="#2563eb" opacity={focused?1:glow}/>
        <circle className="demo-point" cx={x} cy={y} r={focused?6:5+point.strength*1.6}
          fill={focused?"#2563eb":point.color} opacity={focused?1:Math.max(.24,point.alpha)}/>
        <text x={x+11} y={y+4} fontSize="11" fill="currentColor">{i+1}</text></>;
      return <g key={i} onPointerEnter={()=>setHover(i)} onPointerLeave={()=>setHover(null)}
        onFocus={()=>setHover(i)} onBlur={()=>setHover(null)}>
        {select?<Activate label={label+" "+(i+1)} selected={focused} action={()=>select(i)}>{node}</Activate>:node}
      </g>;
    })}
  </svg>;
}

function KnnDemo(){
  const t=useText(),[k,setK]=useState(3),[root,setRoot]=useState<number|null>(3);
  const nearest=useMemo(()=>root===null?[]:specimen.map((point,index)=>({index,distance:distance(point,specimen[root])}))
    .filter(item=>item.index!==root).sort((a,b)=>a.distance-b.distance||a.index-b.index).slice(0,k),[root,k]);
  const layer=useMemo<GraphLayer|undefined>(()=>root===null?undefined:
    {kind:"graph",neighbors:nearest.map(item=>item.index),edges:nearest.map(item=>[root,item.index])},[root,nearest]);
  return <DemoCard id="knn" title={t("K-nearest neighbors","K 近邻")} reset={()=>{setK(3);setRoot(3);}}
    lead={t("Choose any point, then increase K. The graph connects the closest points in this coordinate system.",
      "点击任一点，再增大 K。图会连接此坐标系下距离最近的点。")} lesson="neighbors" action={t("Try Graph Lab","实操图结构分析")}>
    <TeachingGraph points={specimen} root={root} select={setRoot} layer={layer} label={t("Teaching KNN graph","KNN 教学图")}/>
    <NumericParameter label={t("Teaching neighbors","示例邻居数")} value={k} min={1} max={7} onChange={setK}/>
    <output className="method-result">{t("Distance to the Kth neighbor","第 K 个邻居距离")} · {nearest.at(-1)?.distance.toFixed(2)??"—"} {t("demo units","示例单位")}</output>
    <p>{t("A feature graph uses the same search on molecular representations, where the distances have different meaning.",
      "特征图在分子表示空间中采用同样的搜索，其距离含义不同于组织坐标。")}</p>
  </DemoCard>;
}

function FusionDemo(){
  const t=useText(),[weight,setWeight]=useState(60),[distanceA,setDistanceA]=useState(2),[distanceB,setDistanceB]=useState(1);
  const w=weight/100,a=w*distanceA**2,b=(1-w)*distanceB**2;
  return <DemoCard id="fusion" reset={()=>{setWeight(60);setDistanceA(2);setDistanceB(1);}} title={t("Weighted fusion","加权融合")}
    lead={t("Adjust A’s weight or either distance. Each distance describes two points in a balanced modality block.",
      "调整 A 的权重或任一距离。各距离描述同一对位点在尺度平衡后的组学表示中的差异。")}
    formula={<span>d<sup>2</sup> = w<sub>A</sub>d<sub>A</sub><sup>2</sup> + w<sub>B</sub>d<sub>B</sub><sup>2</sup></span>} lesson="fusion" action={t("Explore fusion","实操多组学融合")}>
    <div className="fusion-distance">
      <NumericParameter slider={false} label={t("Distance A","距离 A")} value={distanceA} min={0} max={3} step={.25} onChange={setDistanceA}/>
      <NumericParameter slider={false} label={t("Distance B","距离 B")} value={distanceB} min={0} max={3} step={.25} onChange={setDistanceB}/>
    </div>
    <NumericParameter label={t("Modality A weight","组学 A 权重")} value={weight} min={0} max={100} unit="%" onChange={setWeight}/>
    <div className="method-presets">{[0,50,100].map(share=><button type="button" className="btn secondary" key={share} aria-pressed={share===weight}
      onClick={()=>setWeight(share)}>{share}% A</button>)}</div>
    <svg className="method-diagram fusion-chart" viewBox="0 0 280 124" role="img" aria-label={t("Squared distance contributions","平方距离贡献")}>
      {[[a,"A","#3f7aad"],[b,"B","#a8622b"],[a+b,t("Total","合计"),"#08766f"]].map(([value,label,color],i)=><g key={label}>
        <text fill="currentColor" x="10" y={25+i*29} fontSize="11">{label}</text>
        <line x1="62" y1={22+i*29} x2="248" y2={22+i*29} stroke="currentColor" opacity=".18"/>
        <line x1="62" y1={22+i*29} x2={62+186*Number(value)/9} y2={22+i*29} stroke={String(color)} strokeWidth="5"/>
        <circle cx={62+186*Number(value)/9} cy={22+i*29} r="4" fill={String(color)}/>
        <text fill="currentColor" x="257" y={25+i*29} fontSize="10">{Number(value).toFixed(1)}</text>
      </g>)}
      {[0,3,6,9].map(v=><text key={v} x={62+186*v/9} y="109" textAnchor="middle" fontSize="10" fill="currentColor">{v}</text>)}
    </svg>
    <output className="method-result">A {a.toFixed(2)} + B {b.toFixed(2)} = {(a+b).toFixed(2)} · {t("Fused distance","融合距离")} {Math.sqrt(a+b).toFixed(2)}</output>
    <p>{t("The identity follows from Euclidean distance after scaling each balanced block by √w and concatenating. Weights describe an analysis choice.",
      "将每组尺度平衡后的表示乘以 √w 并拼接后，其欧氏距离满足上式。权重由分析者设定。")}</p>
  </DemoCard>;
}

function JaccardDemo(){
  const t=useText(),[a,setA]=useState([0,1,2]),[b,setB]=useState([1,2,4]);
  const union=[...new Set([...a,...b])],shared=a.filter(near=>b.includes(near));
  const positions:Point[]=[[32,54],[91,37],[157,40],[220,57],[169,135],[70,135],[126,90]];
  const graph=useMemo<GraphLayer|undefined>(()=>{
    const neighbors=[...new Set([...a,...b])];
    if(!neighbors.length)return undefined;
    const tones=new Map<number,GraphTone>(neighbors.map(i=>[i,a.includes(i)&&b.includes(i)?"shared":a.includes(i)?"a":"b"]));
    return {kind:"graph",neighbors,tones,edges:neighbors.map(i=>[6,i])};
  },[a,b]);
  return <DemoCard id="jaccard" reset={()=>{setA([0,1,2]);setB([1,2,4]);}} title={t("Neighborhood Jaccard","邻域 Jaccard")}
    lead={t("Toggle membership in the outgoing sets of graph A and graph B for the same center position.",
      "切换位点在图 A 和图 B 的出邻域中的归属。两图共享同一个中心位点。")} lesson="neighbors" action={t("Inspect actual neighborhood overlap","检查真实邻域重合")}>
    <TeachingGraph points={positions} root={6} layer={graph} label={t("Two teaching neighborhoods","两组教学邻域")}/>
    <div className="demo-legend">{([["a",t("A only","仅 A")],["shared",t("Shared","共同")],["b",t("B only","仅 B")]] as const)
      .map(([tone,label])=><span key={tone}><i style={{background:graphTones[tone]}}/>{label}</span>)}</div>
    {([["A",a,setA],["B",b,setB]] as const).map(([label,items,setItems])=><div className="demo-set" key={label} role="group"
      aria-label={t("Graph "+label+" membership","图 "+label+" 邻域")}>
      <b>{label}</b>{positions.slice(0,6).map((_,i)=><button className="btn secondary" type="button" key={i} aria-pressed={items.includes(i)}
        onClick={()=>setItems(items.includes(i)?items.filter(value=>value!==i):[...items,i])}>{i+1}</button>)}</div>)}
    <output className="method-result">J = |A ∩ B| / |A ∪ B| = {shared.length} / {union.length} = {union.length?(shared.length/union.length).toFixed(3):"—"}</output>
    <p>{t("Zero means no shared neighbors in a nonempty union. Two empty sets leave the score undefined.",
      "并集非空且没有共同邻居时相似度为零。两个邻域都为空时，分数未定义。")}</p>
  </DemoCard>;
}

const pictures:Record<string,readonly Point[]>={
  tissue:specimen,
  balance:[[48,47],[73,63],[111,54],[192,51],[202,73],[147,135],[129,148],[201,132]],
  embed:[[47,55],[69,50],[60,76],[186,52],[199,72],[124,124],[113,147],[148,148]],
};
function RepresentationDemo(){
  const t=useText(),[selected,setSelected]=useState(3),[space,setSpace]=useState("tissue");
  const names={tissue:t("Tissue","组织空间"),balance:t("Reduced representation","降维表示"),embed:t("UMAP","UMAP")};
  return <DemoCard id="representations" reset={()=>{setSelected(3);setSpace("tissue");}} title={t("From matrices to an embedding","从矩阵到低维嵌入")}
    lead={t("Track a position ID across three coordinate systems in this conceptual example.","在此概念示意中追踪同一位点 ID，比较三种坐标系。")}
    lesson="interpretation" action={t("Inspect features on a real slice","在真实切片解释特征")}>
    <div className="method-presets" role="group" aria-label={t("Representation","表示空间")}>
      {Object.entries(names).map(([key,label])=><button type="button" className="btn secondary" aria-pressed={space===key}
        key={key} onClick={()=>setSpace(key)}>{label}</button>)}
    </div>
    <svg className="method-diagram" viewBox="0 0 252 186" role="group" aria-label={t("Conceptual positions","概念示意位点")}>
      {pictures[space].map(([x,y],i)=><Activate key={i} label={t("Position ","位点 ")+(i+1)} selected={selected===i} action={()=>setSelected(i)}>
        <circle cx={x} cy={y} r={selected===i?9:6} fill={selected===i?"#2563eb":"#a3a9b4"}/>
        <text x={x+10} y={y+4} fill="currentColor" fontSize="12">{i+1}</text>
      </Activate>)}
    </svg>
    <output className="method-result">{t("Shared position ID","共享位点 ID")} · P{selected+1}</output>
    <p>{t("PCA, LSI or SVD reduce molecular feature dimensions. UMAP represents neighborhoods in two dimensions. The tissue coordinates stay attached to the original position ID.",
      "PCA、LSI 或 SVD 降低分子特征维数，UMAP 用二维图表达邻域。真实组织坐标随原始位点 ID 保持对应。")}</p>
  </DemoCard>;
}

function assignments(centers:readonly Point[]){
  return specimen.map(point=>centers.reduce((best,center,i)=>distance(point,center)<distance(point,centers[best])?i:best,0));
}
function initialCenters(count:number){
  return [specimen[0],specimen[4],specimen[6],specimen[3]].slice(0,count);
}
function KMeansDemo(){
  const t=useText(),[count,setCount]=useState(2),[playing,play]=useState(false);
  const [state,setState]=useState(()=>({centers:initialCenters(2),iteration:0,done:false}));
  const labels=assignments(state.centers);
  function reset(k:number){play(false);setState({centers:initialCenters(k),iteration:0,done:false});}
  function tick(){
    setState(current=>{
      if(current.done)return current;
      const groups=assignments(current.centers);
      const centers=current.centers.map((prior,i)=>{
        const points=specimen.filter((_,j)=>groups[j]===i);
        return points.length?[points.reduce((sum,p)=>sum+p[0],0)/points.length,points.reduce((sum,p)=>sum+p[1],0)/points.length] as Point:prior;
      });
      return {centers,iteration:current.iteration+1,done:centers.every((center,i)=>distance(center,current.centers[i])<1e-8)};
    });
  }
  useEffect(()=>{
    if(!playing||state.done)return;
    const clock=setInterval(tick,620);
    return ()=>clearInterval(clock);
  },[playing,state.done]);
  return <DemoCard id="kmeans" title={t("K-means","K-means 聚类")}
    lead={t("Run distance assignment and centroid updates on eight teaching points. Crosses mark the current centroids.",
      "对八个教学位点运行最近质心分配及质心更新。十字表示当前质心。")} lesson="fusion" action={t("Cluster a real slice","聚类真实切片")}>
    <svg className="method-diagram" viewBox="0 0 252 186" role="img" aria-label={t("Teaching K-means","K-means 教学图")}>
      {specimen.map(([x,y],i)=><circle className="demo-point" key={i} cx={x} cy={y} r="6" fill={clusterColorById(labels[i])}/>)}
      {state.centers.map(([x,y],i)=><path key={i} d={`M${x-9},${y}h18 M${x},${y-9}v18`} stroke={clusterColorById(i)} strokeWidth="2.5"/>)}
    </svg>
    <NumericParameter label={t("Teaching clusters","示例聚类数")} value={count} min={2} max={4} onChange={value=>{setCount(value);reset(value);}}/>
    <div className="method-presets">
      <button className="btn secondary" type="button" onClick={tick} disabled={state.done}><StepForward size={14}/>{t("Step","单步")}</button>
      <button className="btn secondary" type="button" onClick={()=>play(!playing)} disabled={state.done}>
        {playing&&!state.done?<Pause size={14}/>:<Play size={14}/>} {playing&&!state.done?t("Pause","暂停"):t("Play","播放")}</button>
      <button className="btn secondary" type="button" onClick={()=>reset(count)}><RotateCcw size={14}/>{t("Reset","重置")}</button>
    </div>
    <output className="method-result">{t("Iteration","迭代")} {state.iteration} · {state.done?t("Centroids stable","质心稳定"):t("Within-cluster squared distance","簇内平方距离")} {
      specimen.reduce((sum,point,i)=>sum+distance(point,state.centers[labels[i]])**2,0).toFixed(1)}</output>
    <p>{t("Different starting centroids or cluster counts can yield different partitions. Convergence can be local.","初始化质心或聚类数变化可产生不同分区，算法可能收敛于局部解。")}</p>
  </DemoCard>;
}

function MatchingDemo(){
  const t=useText(),[aligned,setAligned]=useState(false),[split,setSplit]=useState(true);
  const positions=specimen.map((_,i)=>"P"+(i+1));
  const reference=[0,0,0,1,1,2,2,2],candidate=split?[2,2,3,0,0,1,1,1]:[2,2,2,0,0,1,1,1];
  const {matches,overlap}=alignClusters({positions,labels:reference,count:3},{positions,labels:candidate,count:split?4:3});
  const count=matches.reduce<number>((sum,column,row)=>sum+(column===null?0:overlap[row][column]),0);
  return <DemoCard id="matching" reset={()=>{setAligned(false);setSplit(true);}} title={t("Hungarian cluster matching","匈牙利簇匹配")}
    lead={t("This matrix counts shared IDs between two teaching partitions. Inspect how the maximum-overlap assignment changes colors.",
      "矩阵统计两种教学分区共享的位点 ID。观察最大重合匹配如何改变配色。")} lesson="comparison" action={t("Compare real partitions","比较真实分区")}>
    <table className="demo-matrix"><thead><tr><th>B / A</th>{[0,1,2].map(i=><th key={i} style={{borderColor:clusterColorById(i)}}>A{i+1}</th>)}</tr></thead>
      <tbody>{overlap.map((values,row)=><tr key={row}>
        <th style={{borderColor:aligned?(matches[row]===null?"#a3a9b4":clusterColorById(matches[row])):clusterColorById(row)}}>B{row+1}</th>
        {values.map((value,col)=><td key={col} data-match={aligned&&matches[row]===col}>{value}</td>)}
      </tr>)}</tbody></table>
    <label className="analysis-check"><input type="checkbox" checked={split} onChange={event=>setSplit(event.target.checked)}/>{t("Split one candidate cluster","拆分一个候选簇")}</label>
    <label className="analysis-check"><input type="checkbox" checked={aligned} onChange={event=>setAligned(event.target.checked)}/>{t("Align display colors","匹配显示配色")}</label>
    <output className="method-result">{t("Maximum matched positions","最大匹配位点数")} · {count} / {positions.length} · {t("Unmatched candidate clusters","未匹配候选簇")} · {matches.filter(item=>item===null).length}</output>
    <p>{t("Assigning colors preserves both original cluster IDs. Overlap reflects shared membership in this example.",
      "匹配配色保留两套原始簇编号。重合表示同一批位点在两种分区的归属关系。")}</p>
  </DemoCard>;
}

export function MethodsDemos(){
  return <div className="method-demo-grid"><KnnDemo/><FusionDemo/><JaccardDemo/><RepresentationDemo/><KMeansDemo/><MatchingDemo/></div>;
}
