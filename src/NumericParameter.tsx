import { useEffect, useId, useRef, useState } from "react";
import { useText } from "./i18n";
import {InfoTip} from "./WorkspaceToolbar";

export function NumericParameter({label, value, min, max, step=1, unit, hint, slider=true, sliderId, onChange, onGesture}: {
  label: string; value: number; min: number; max: number; step?: number;
  unit?: string; hint?: string; slider?: boolean; sliderId?: string;
  onChange: (value: number)=>void; onGesture?: (active: boolean)=>void;
}) {
  const t=useText(), id=useId();
  const [draft,setDraft]=useState<string|null>(null);
  const [invalid,setInvalid]=useState(false);
  const canceled=useRef(false), finish=useRef<()=>void>(undefined);
  useEffect(()=>()=>finish.current?.(),[]);

  function finishEdit(text: string) {
    setDraft(null);
    if (canceled.current) { canceled.current=false; return; }
    const next=Number(text), increments=(next-min)/step;
    if (!text.trim() || !Number.isFinite(next) || next<min || next>max ||
        Math.abs(increments-Math.round(increments))>1e-7) {
      setInvalid(true);
      return;
    }
    setInvalid(false);
    if (next!==value) onChange(next);
  }

  function startGesture() {
    if (!onGesture || finish.current) return;
    onGesture(true);
    const end=()=>{
      window.removeEventListener("pointerup",end);
      window.removeEventListener("pointercancel",end);
      window.removeEventListener("blur",end);
      finish.current=undefined;
      onGesture(false);
    };
    finish.current=end;
    window.addEventListener("pointerup",end);
    window.addEventListener("pointercancel",end);
    window.addEventListener("blur",end);
  }

  const help=invalid?t(`Enter ${min}–${max} in steps of ${step}. The previous value was kept.`,
    `请输入 ${min}–${max} 范围内的数值，步长为 ${step}。已保留上一次有效值。`):hint;
  return <div className="numeric-parameter">
    <div className="numeric-heading"><span className="numeric-label"><label htmlFor={id}>{label}</label>
      {hint&&<InfoTip label={label}>{hint}</InfoTip>}</span>
      <span className="numeric-value"><input id={id} type="number" value={draft??value}
        min={min} max={max} step={step} aria-invalid={invalid||undefined} aria-describedby={help?id+"-help":undefined}
        onFocus={()=>setInvalid(false)} onChange={e=>setDraft(e.target.value)}
        onBlur={e=>{if (draft!==null) finishEdit(e.currentTarget.value);}}
        onKeyDown={e=>{
          if (e.key!=="Enter"&&e.key!=="Escape") return;
          e.preventDefault();
          canceled.current=e.key==="Escape"&&draft!==null;
          e.currentTarget.blur();
        }}/>{unit&&<span aria-hidden="true">{unit}</span>}</span>
    </div>
    {slider&&<input id={sliderId} className="parameter-slider" type="range" aria-label={label}
      aria-describedby={help?id+"-help":undefined} aria-valuetext={unit?`${value}${unit}`:undefined}
      min={min} max={max} step={step} value={value} onPointerDown={startGesture}
      onChange={e=>{setInvalid(false);setDraft(null);onChange(e.currentTarget.valueAsNumber);}}/>}
    {help&&<small id={id+"-help"} className={invalid?"parameter-error":undefined} role={invalid?"alert":undefined}>{help}</small>}
  </div>;
}
