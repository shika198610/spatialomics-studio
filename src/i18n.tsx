import { createContext, useContext } from "react";
export const Locale = createContext(false);
export function useText() {
  const zh = useContext(Locale);
  return (en: string, cn: string) => (zh ? cn : en);
}
export const zhSaved = () => {
  try {
    return localStorage.getItem("spatialomics-language") === "zh";
  } catch {
    return false;
  }
};
