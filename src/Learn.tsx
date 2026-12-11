import {ArrowRight,ArrowUpRight,BookOpen,Compass,Layers3,Route} from "lucide-react";
import {analysisExamples,exampleHref,exampleVersion} from "./analysisExamples";
import {GuideCatalog,useGuide} from "./Guide";
import {useText} from "./i18n";
import {Foot} from "./Shared";

const sections=[
  {id:"start",Icon:Compass,title:["Quick Start","快速入门"],body:["Open a real slice and find your way around the workspace.","打开真实切片，认识工作台主要操作。"],image:"previews/hln.png"},
  {id:"tutorials",Icon:Route,title:["Guided Workflows","任务教程"],body:["Follow eight tasks and keep track of what you have practiced.","通过八项任务学习，并记录实际操作进度。"],image:""},
  {id:"examples",Icon:Layers3,title:["Analysis Examples","分析案例"],body:["Explore real results with their original data and settings.","用原始数据和有效设置复现代表性分析。"],image:"learn/partitions.png"},
  {id:"methods",Icon:BookOpen,title:["Methods & Reference","科学方法与参考"],body:["Try the demonstrations and look up the scientific details.","体验方法演示，查阅算法与科学参考资料。"],image:""},
] as const;

export function LearnNav({section}:{section?:string}){
  const t=useText();
  return <nav className="learn-nav" aria-label={t("Learn sections","学习指南分区")}>
    <a href="#/learn" aria-current={!section?"page":undefined}>{t("Overview","概览")}</a>
    {sections.map(item=><a key={item.id} href={"#/learn/"+item.id} aria-current={section===item.id?"page":undefined}>{t(item.title[0],item.title[1])}</a>)}
  </nav>;
}

export function Learn({section}:{section?:string}){
  const t=useText(),guide=useGuide();
  const current=sections.find(item=>item.id===section);
  const base=import.meta.env.BASE_URL;
  return <>
    <main className="container inner-page learn-page">
      <LearnNav section={section}/>
      {current?<div className="learn-heading"><h1>{t(current.title[0],current.title[1])}</h1><p className="lede">{t(current.body[0],current.body[1])}</p></div>:
        <div className="learn-hero">
          <div><h1>{t("Learn SpatialOmics Studio","从第一次探索到完整的科研分析")}</h1>
            <p className="lede">{t("Explore spatial multi-omics through guided tasks, real analysis examples, and scientific methods.",
              "通过任务教程、真实分析案例和科学方法，探索空间多组学数据。")}</p></div>
          <figure><img src={base+"previews/brain-atac.png"} alt={t("Measured spatial expression on a paired mouse brain section","配对小鼠脑切片的实测空间表达")}/>
            <figcaption>{t("Mouse brain · RNA + ATAC","小鼠脑 · RNA + ATAC")}</figcaption></figure>
        </div>}
      {!current&&<div className="learn-grid">{sections.map(({id,Icon,title,body,image})=><a key={id} className="learn-card" href={"#/learn/"+id}>
        <div><span className="learn-icon"><Icon size={21}/></span><h2>{t(title[0],title[1])}</h2><p>{t(body[0],body[1])}</p></div>
        <div className="learn-card-visual" aria-hidden="true">
          {image?<img src={base+image} alt="" loading="lazy"/>:
            id==="tutorials"?<ol className="learn-flow"><li>{t("Explore","探索")}</li><li>{t("Analyze","分析")}</li><li>{t("Export","导出")}</li></ol>:
              <span className="learn-formula">J = <span><span>|A ∩ B|</span><span>|A ∪ B|</span></span></span>}
        </div>
        <ArrowRight className="learn-arrow" size={19} aria-hidden="true"/>
      </a>)}</div>}
      {section==="start"&&<section className="learn-start">
        <div><h2>{t("Your first spatial analysis","开始第一次空间探索")}</h2>
          <ol><li>{t("Select the human lymph node slice.","选择人类淋巴结切片。")}</li>
            <li>{t("Zoom into the tissue and select a measured position.","放大组织，选择一个真实测量位点。")}</li>
            <li>{t("Switch assays or search the measured features.","切换组学，或搜索实测特征。")}</li></ol>
          <button className="btn primary" onClick={()=>guide.start("tour")}>{t("Start workspace tour","启动工作台导览")}<ArrowRight size={16}/></button>
        </div>
        <img src={base+"previews/hln.png"} alt={t("Human lymph node spatial expression","人类淋巴结空间表达")}/>
      </section>}
      {section==="tutorials"&&<GuideCatalog/>}
      {section==="examples"&&<>
        <p className="learn-note">{t("Each case opens in a new tab with its documented settings.","每个案例在新标签页用记录的参数打开。")}</p>
        <div className="learn-examples">{analysisExamples.map(example=><article key={example.id}>
          <img src={base+example.image} alt={t(...example.title)} loading="lazy"/>
          <div className="case-copy"><h2>{t(...example.title)}</h2>
            <p>{t(...example.description)}</p><p className="case-note">{t(...example.note)}</p>
            <details><summary>{t("Data and provenance","数据与来源")}</summary>
              <code>{example.source}</code><p>{t("Slice SHA-256","切片 SHA-256")} <code>{exampleVersion(example).sha256.slice(0,12)}…</code></p>
            </details>
            <a className="text-link" href={exampleHref(example)} target="_blank" rel="noopener">{t("Open in workspace","在工作台打开")}<ArrowUpRight size={16}/></a>
          </div>
        </article>)}</div>
      </>}
    </main>
    <Foot/>
  </>;
}
