import { useLayoutEffect, useRef } from "react";

export function SlidingIndicator({
  selected,
  kind,
}: {
  selected: string | boolean;
  kind: "nav" | "segment";
}) {
  const ref = useRef<HTMLSpanElement>(null);

  useLayoutEffect(() => {
    const indicator = ref.current!;
    const group = indicator.parentElement!;
    const target = group.querySelector<HTMLElement>(
      kind === "nav" ? 'a[aria-current="page"]' : 'button[aria-pressed="true"]',
    );
    if (!target) {
      indicator.removeAttribute("data-positioned");
      return;
    }

    function update() {
      if (!target) return;
      indicator.style.setProperty("--indicator-x", target.offsetLeft + "px");
      indicator.style.setProperty("--indicator-width", target.offsetWidth + "px");
      indicator.setAttribute("data-positioned", "");
    }

    update();
    const observer = new ResizeObserver(update);
    observer.observe(group);
    for (const item of Array.from(group.children)) {
      if (item !== indicator) observer.observe(item);
    }
    return () => observer.disconnect();
  }, [kind, selected]);

  return <span className={kind + "-indicator"} ref={ref} aria-hidden="true" />;
}
