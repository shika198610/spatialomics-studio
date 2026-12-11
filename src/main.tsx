import React,{Activity,useEffect,useState} from "react";
import { createRoot } from "react-dom/client";
import { Globe2 } from "lucide-react";
import { Catalog, defaultDataset, useLocalCatalog } from "./datasets";
import { Locale, zhSaved } from "./i18n";
import { Brand } from "./Shared";
import { Home, Datasets, Methods } from "./Pages";
import { Workspace } from "./Workspace";
import { SlidingIndicator } from "./SlidingIndicator";
import { InterfaceSettings,ThemeControl,VisualProvider } from "./visualSettings";
import {GuideProvider} from "./Guide";
import {Learn} from "./Learn";
import {exampleById} from "./analysisExamples";
import "@fontsource-variable/inter";
import "@fontsource-variable/noto-sans-sc";
import "./style.css";
import "./advanced.css";
import "./usability.css";
import "./finalPolish.css";

function readRoute() {
  const [address,query]=location.hash.replace(/^#\/?/, "").split("?");
  const [path, id, extra] = address.split("/");
  if (extra !== undefined || (id !== undefined && (!["workspace","datasets","learn"].includes(path) ||
      (path==="learn"?!["start","tutorials","examples","methods"].includes(id):!/^[a-z0-9-]{1,32}$/.test(id))))) {
    return { page: "404", dataset: undefined };
  }
  const params=new URLSearchParams(query);
  return {page:path==="methods"?"learn":path||"home",dataset:path==="learn"?undefined:id,
    section:path==="methods"?"methods":path==="learn"?id:undefined,module:params.get("module"),
    demo:params.get("demo"),tutorial:params.get("tutorial"),example:params.get("example")};
}
function App() {
  const [zh, setZh] = useState(zhSaved),
    [route, setRoute] = useState(readRoute);
  const [lastWorkspace,setLastWorkspace]=useState(()=>route.page==="workspace"?route:undefined);
  const {entries,ready,refresh} = useLocalCatalog();
  const {dataset} = route;
  const current = entries.find(item=>item.id===(dataset??defaultDataset));
  const loading = !!dataset?.startsWith("local-")&&!current&&!ready;
  const page = dataset&&!current&&!loading ? "404" : route.page;
  const workspaceRoute=page==="workspace"?route:lastWorkspace;
  const workspaceDataset=workspaceRoute&&entries.find(item=>item.id===(workspaceRoute.dataset??defaultDataset));
  const example=exampleById(workspaceRoute?.example);
  const workspaceLink="#/workspace"+(lastWorkspace?.dataset?"/"+lastWorkspace.dataset:"")+
    (lastWorkspace?.module?"?module="+lastWorkspace.module:"");
  useEffect(() => {
    const go = () => {
      const next = readRoute();
      if (next.page !== page || !next.dataset) window.scrollTo(0,0);
      setRoute(next);
      if(next.page==="workspace")setLastWorkspace(next);
    };
    window.addEventListener("hashchange", go);
    return () => window.removeEventListener("hashchange", go);
  }, [page]);
  useEffect(() => {
    document.documentElement.lang = zh ? "zh-CN" : "en";
    try {
      localStorage.setItem("spatialomics-language", zh ? "zh" : "en");
    } catch {}
  }, [zh]);
  const names: Record<string, string> = {
    home: zh ? "首页" : "Home",
    datasets: zh ? "数据集" : "Datasets",
    workspace: zh ? "工作台" : "Workspace",
    learn: zh ? "学习指南" : "Learn",
  };
  useEffect(() => {
    document.title = (names[page] || "404") + " · SpatialOmics Studio";
  }, [page, zh]);
  return (
    <Locale.Provider value={zh}>
      <Catalog.Provider value={{entries,refresh}}>
      <GuideProvider requested={route.tutorial??null} legacyHref={"#/workspace/"+(current?.id??defaultDataset)+"?module=guided"}>
      <header className="site-header">
        <div className="header-in">
          <Brand />
          <nav aria-label={zh ? "主导航" : "Main navigation"}>
            {Object.entries(names).map(([k, v]) => (
              <a
                href={k==="home"?"#/":k==="workspace"?workspaceLink:"#/"+k}
                key={k}
                aria-current={page === k ? "page" : undefined}
              >
                {v}
              </a>
            ))}
            <SlidingIndicator kind="nav" selected={page} />
          </nav>
          <div className="header-tools"><InterfaceSettings/><ThemeControl/><button
            className="lang"
            aria-label={zh ? "Switch to English" : "切换到中文"}
            onClick={() => setZh(!zh)}
          >
            <Globe2 size={15} />
            {zh ? "English" : "中文"}
          </button></div>
        </div>
      </header>
      {(page!=="workspace"||loading)&&<div className="route-content" key={page}>
        {loading?<div className="message" role="status">{zh?"正在读取本地数据集…":"Loading local dataset…"}</div>
        : page==="learn"?(
          route.section==="methods"?<Methods demo={route.demo} />:<Learn section={route.section}/>
        ) : !Object.hasOwn(names, page) ? (
          <div className="message">
            <h1>404</h1>
            <a href="#/">{names.home}</a>
          </div>
        ) : page === "home" ? (
          <Home />
        ):<Datasets highlight={dataset}/>}
      </div>}
      {workspaceDataset&&<Activity mode={page==="workspace"?"visible":"hidden"}>
        <div className={page==="workspace"?"route-content":"parked-workspace"}>
          <Workspace dataset={workspaceDataset} entry={workspaceRoute?.module}
            example={example?.dataset===workspaceDataset.id&&example.module===workspaceRoute?.module?example:undefined}/>
        </div>
      </Activity>}
      </GuideProvider>
      </Catalog.Provider>
    </Locale.Provider>
  );
}
createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <VisualProvider><App /></VisualProvider>
  </React.StrictMode>,
);
