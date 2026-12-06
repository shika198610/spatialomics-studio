import { useEffect, useRef, useState } from "react";
import { Crosshair, Pause, Play } from "lucide-react";
import { useText } from "./i18n";

const media = import.meta.env.BASE_URL + "media/";

export function ProductDemo() {
  const t = useText();
  const video = useRef<HTMLVideoElement>(null);
  const [visible, setVisible] = useState(false);
  const [intent, setIntent] = useState<boolean | null>(null);
  const [running, setRunning] = useState(false);
  const [failed, setFailed] = useState(false);
  const [posterOnly, setPosterOnly] = useState(true);
  const [reduced, setReduced] = useState(() => matchMedia("(prefers-reduced-motion: reduce)").matches);
  const [activeTab, setActiveTab] = useState(() => !document.hidden);

  useEffect(() => {
    const node = video.current!;
    const query = matchMedia("(prefers-reduced-motion: reduce)");
    const preference = () => { setReduced(query.matches); setIntent(null); };
    const visibility = () => setActiveTab(!document.hidden);
    const observer = new IntersectionObserver(([entry]) => setVisible(entry.isIntersecting), {threshold: 0.15});
    observer.observe(node);
    query.addEventListener("change", preference);
    document.addEventListener("visibilitychange", visibility);
    return () => {
      observer.disconnect();
      query.removeEventListener("change", preference);
      document.removeEventListener("visibilitychange", visibility);
    };
  }, []);

  useEffect(() => {
    const node = video.current!;
    if (failed || !visible || !activeTab || !(intent ?? !reduced)) {
      node.pause();
      return;
    }
    let subscribed = true;
    node.play().catch(() => {
      if (subscribed) { setPosterOnly(true); setIntent(false); }
    });
    return () => { subscribed = false; };
  }, [visible, activeTab, intent, reduced, failed]);

  function toggle() {
    const node = video.current!;
    if (!node.paused) {
      setIntent(false);
      node.pause();
    } else {
      node.play().then(() => setIntent(true)).catch(() => {setPosterOnly(true);setIntent(false);});
    }
  }

  return <figure className="product-demo hero-reveal">
    <div className="demo-frame">
      <video ref={video} src={media + "workspace-demo.webm"} poster={media + "workspace-poster.webp"}
        muted loop playsInline preload="none" aria-label={t("Workspace demonstration","工作台演示视频")}
        onPlaying={() => {setRunning(true);setPosterOnly(false);}} onPause={() => setRunning(false)}
        onError={() => {setFailed(true);setRunning(false);setPosterOnly(true);}} />
      {posterOnly && <img src={media + "workspace-poster.webp"} alt={t("Mouse spleen RNA expression in the workspace","工作台中的小鼠脾脏 RNA 表达")} />}
    </div>
    <figcaption>
      <span className="inline"><Crosshair size={15}/>{t("Workspace demo","工作台演示")} <span aria-hidden="true">/</span> {t("Mouse Spleen","小鼠脾脏")} · Cd74</span>
      {!failed && <button className="demo-toggle" type="button" onClick={toggle}
        aria-label={running?t("Pause demo","暂停演示"):t("Play demo","播放演示")}>
        {running?<Pause size={15}/>:<Play size={15}/>}
      </button>}
    </figcaption>
  </figure>;
}

