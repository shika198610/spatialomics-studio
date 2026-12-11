import { useMemo } from "react";
import { alignClusters } from "./clusterAlignment";
import { clusterColorById, type ClusterColorResolver } from "./clusterColors";
import type { Comparison, Grouping } from "./analysisApi";
import { useText } from "./i18n";
import { SlidingIndicator } from "./SlidingIndicator";
import {alternateCluster,useVisuals} from "./visualSettings";
import {guideAction} from "./Guide";

export type PaletteMode = "shared" | "aligned";

export function useCompareColors(result: Comparison|undefined, mode: PaletteMode, preferred: string|null) {
  const {settings}=useVisuals();
  const colorForId=settings.categorical==="contrast"?alternateCluster:clusterColorById;
  const reference=result?.results.find(group=>group.modality===preferred)
    ??result?.results.find(group=>group.modality==="Fusion")??result?.results[0];
  const alignments=useMemo(()=>{
    if (!result||!reference||mode!=="aligned") return {};
    const partition=(group:Grouping)=>({positions:result.positions,labels:group.labels,count:group.sizes.length});
    return Object.fromEntries(result.results.filter(group=>group!==reference).map(group=>{
      const alignment=alignClusters(partition(reference),partition(group));
      const color:ClusterColorResolver=id=>{
        const referenceId=alignment.matches[id];
        return referenceId==null?"#bec3ca":colorForId(referenceId);
      };
      return [group.modality,{...alignment,color}];
    }));
  },[result,reference,mode,colorForId]);
  return {reference,alignments};
}

export function PaletteControl({mode,setMode,result,reference,setReference,name}: {
  mode:PaletteMode; setMode:(mode:PaletteMode)=>void; result:Comparison; reference:string;
  setReference:(modality:string)=>void; name:(modality:string)=>string;
}) {
  const t=useText();
  return <div className="palette-control" data-guide="palette">
    <div className="segment" role="group" aria-label={t("Cluster color mode","聚类配色模式")}>
      <button type="button" aria-pressed={mode==="shared"} onClick={()=>{setMode("shared");guideAction("palette-shared");}}>{t("Shared Palette","统一色板")}</button>
      <button type="button" aria-pressed={mode==="aligned"} onClick={()=>setMode("aligned")}>{t("Aligned Colors","簇匹配配色")}</button>
      <SlidingIndicator kind="segment" selected={mode}/>
    </div>
    {mode==="aligned"&&<label className="palette-reference"><span>{t("Reference result","参考结果")}</span>
      <select className="select-feature" value={reference} onChange={event=>{setReference(event.target.value);guideAction("palette-reference");}}>
        {result.results.map(group=><option key={group.modality} value={group.modality}>{name(group.modality)}</option>)}
      </select></label>}
  </div>;
}

export function OverlapTable({alignment, reference}: {
  alignment:ReturnType<typeof alignClusters>; reference:string;
}) {
  const t=useText(), columns=alignment.overlap[0]?.length??0;
  return <details className="overlap-details">
    <summary>{t("Spot overlaps", "位点重合统计")} · {reference}</summary>
    <div className="overlap-scroll" tabIndex={0} role="region" aria-label={t("Spot overlap matrix","位点重合矩阵")}>
      <table><thead><tr><th scope="col" title={t("Local cluster / Reference cluster","原簇 / 参考簇")}>{t("ID","编号")}</th>
        {Array.from({length:columns},(_,id)=><th scope="col" key={id}>{id+1}</th>)}
      </tr></thead><tbody>{alignment.overlap.map((row,id)=><tr key={id}>
        <th scope="row">{id+1}{alignment.matches[id]===null&&<abbr title={t("Unmatched","未匹配")}> ∅</abbr>}</th>
        {row.map((count,ref)=><td key={ref} data-matched={alignment.matches[id]===ref||undefined}>{count}</td>)}
      </tr>)}</tbody></table>
    </div>
    <small>{t("Highlighted cells show assigned overlaps. Gray denotes unmatched clusters.","高亮格表示匹配重合数，灰色表示未匹配的簇。")}</small>
  </details>;
}
