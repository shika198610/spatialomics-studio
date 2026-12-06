import React, { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { Globe2 } from "lucide-react";
import { Catalog, defaultDataset, useLocalCatalog } from "./datasets";
import { Locale, zhSaved } from "./i18n";
import { Brand } from "./Shared";
import { Home, Datasets, Methods } from "./Pages";
import { Workspace } from "./Workspace";
import { SlidingIndicator } from "./SlidingIndicator";
import "@fontsource-variable/inter";
import "@fontsource-variable/noto-sans-sc";
import "./style.css";

function readRoute() {
  const [path, id, extra] = location.hash.replace(/^#\/?/, "").split("/");
  if (extra !== undefined || (id !== undefined && (!["workspace","datasets"].includes(path) || !/^[a-z0-9-]{1,32}$/.test(id)))) {
    return { page: "404", dataset: undefined };
  }
  return { page: path || "home", dataset: id };
}
function App() {
  const [zh, setZh] = useState(zhSaved),
    [route, setRoute] = useState(readRoute);
  const {entries,ready,refresh} = useLocalCatalog();
  const {dataset} = route;
  const current = entries.find(item=>item.id===(dataset??defaultDataset));
  const loading = !!dataset?.startsWith("local-")&&!current&&!ready;
  const page = dataset&&!current&&!loading ? "404" : route.page;
  useEffect(() => {
    const go = () => {
      const next = readRoute();
      if (next.page !== page || !next.dataset) window.scrollTo(0,0);
      setRoute(next);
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
    methods: zh ? "方法" : "Methods",
  };
  useEffect(() => {
    document.title = (names[page] || "404") + " · SpatialOmics Studio";
  }, [page, zh]);
  return (
    <Locale.Provider value={zh}>
      <Catalog.Provider value={{entries,refresh}}>
      <header className="site-header">
        <div className="header-in">
          <Brand />
          <nav aria-label={zh ? "主导航" : "Main navigation"}>
            {Object.entries(names).map(([k, v]) => (
              <a
                href={k === "home" ? "#/" : "#/" + k}
                key={k}
                aria-current={page === k ? "page" : undefined}
              >
                {v}
              </a>
            ))}
            <SlidingIndicator kind="nav" selected={page} />
          </nav>
          <button
            className="lang"
            aria-label={zh ? "Switch to English" : "切换到中文"}
            onClick={() => setZh(!zh)}
          >
            <Globe2 size={15} />
            {zh ? "English" : "中文"}
          </button>
        </div>
      </header>
      <div className="route-content" key={page}>
        {loading ? <div className="message" role="status">{zh?"正在读取本地数据集…":"Loading local dataset…"}</div>
        : page === "methods" ? (
          <Methods />
        ) : !Object.hasOwn(names, page) ? (
          <div className="message">
            <h1>404</h1>
            <a href="#/">{names.home}</a>
          </div>
        ) : page === "home" ? (
          <Home />
        ) : page === "datasets" ? (
          <Datasets highlight={dataset} />
        ) : (
          current && <Workspace dataset={current} />
        )}
      </div>
      </Catalog.Provider>
    </Locale.Provider>
  );
}
createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
