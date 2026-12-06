import React, { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { Globe2 } from "lucide-react";
import { useSlice } from "./data";
import { Locale, zhSaved } from "./i18n";
import { Brand } from "./Shared";
import { Home, Datasets, Methods } from "./Pages";
import { Workspace } from "./Workspace";
import "./style.css";

const getPage = () => location.hash.replace(/^#\/?/, "") || "home";
function App() {
  const [zh, setZh] = useState(zhSaved),
    [page, setPage] = useState(getPage),
    [retry, setRetry] = useState(0);
  const { data, error } = useSlice(retry);
  useEffect(() => {
    const go = () => {
      setPage(getPage());
      window.scrollTo(0, 0);
    };
    window.addEventListener("hashchange", go);
    return () => window.removeEventListener("hashchange", go);
  }, []);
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
      {page === "methods" ? (
        <Methods />
      ) : !(page in names) ? (
        <div className="message">
          <h1>404</h1>
          <a href="#/">{names.home}</a>
        </div>
      ) : !data ? (
        <div className="message" role="status">
          {error ? (
            <>
              <p>
                {zh
                  ? "无法读取切片，请检查数据文件并重试。"
                  : "Could not read the slice. Check the data file and retry."}
              </p>
              <button
                className="btn secondary"
                onClick={() => setRetry(retry + 1)}
              >
                {zh ? "重试" : "Retry"}
              </button>
            </>
          ) : zh ? (
            "正在读取切片…"
          ) : (
            "Loading tissue section…"
          )}
        </div>
      ) : page === "home" ? (
        <Home data={data} />
      ) : page === "datasets" ? (
        <Datasets data={data} />
      ) : (
        <Workspace data={data} />
      )}
    </Locale.Provider>
  );
}
createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
