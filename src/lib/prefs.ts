// Appearance: follows the system unless the person chooses. Dark is one night:
// the page and every surface share one ground, edged by hairlines.
import { useEffect, useState } from "react";

export type Theme = "system" | "light" | "dark";
const KEY = "mg.theme";

const systemDark = () => window.matchMedia?.("(prefers-color-scheme: dark)").matches ?? false;

export function useTheme() {
  const [theme, setTheme] = useState<Theme>(() => (localStorage.getItem(KEY) as Theme) || "system");
  const [dark, setDark] = useState(() => (theme === "system" ? systemDark() : theme === "dark"));
  useEffect(() => {
    const mq = window.matchMedia?.("(prefers-color-scheme: dark)");
    const apply = () => {
      const d = theme === "system" ? systemDark() : theme === "dark";
      setDark(d);
      document.documentElement.dataset.theme = d ? "dark" : "light";
      document.querySelector('meta[name="theme-color"]')?.setAttribute("content", d ? "#161513" : "#fbfaf7");
    };
    apply();
    try {
      localStorage.setItem(KEY, theme);
    } catch {
      /* ignore */
    }
    mq?.addEventListener("change", apply);
    return () => mq?.removeEventListener("change", apply);
  }, [theme]);
  return { theme, setTheme, dark };
}
