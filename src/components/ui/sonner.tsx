import { useEffect, useState } from "react";
import { Toaster as Sonner } from "sonner";

import { getStoredTheme, THEME_CHANGE_EVENT, type Theme } from "@/lib/theme";

export function Toaster() {
  const [theme, setTheme] = useState<Theme>(() => getStoredTheme());
  const [systemDark, setSystemDark] = useState(
    () => window.matchMedia("(prefers-color-scheme: dark)").matches,
  );

  useEffect(() => {
    const refreshTheme = () => setTheme(getStoredTheme());
    window.addEventListener(THEME_CHANGE_EVENT, refreshTheme);
    window.addEventListener("storage", refreshTheme);
    return () => {
      window.removeEventListener(THEME_CHANGE_EVENT, refreshTheme);
      window.removeEventListener("storage", refreshTheme);
    };
  }, []);

  useEffect(() => {
    const media = window.matchMedia("(prefers-color-scheme: dark)");
    const onChange = (event: MediaQueryListEvent) => setSystemDark(event.matches);
    media.addEventListener("change", onChange);
    return () => media.removeEventListener("change", onChange);
  }, []);

  const resolvedTheme = theme === "system" ? (systemDark ? "dark" : "light") : theme;

  return (
    <Sonner
      theme={resolvedTheme}
      position="bottom-right"
      closeButton
      richColors
      toastOptions={{ style: { fontFamily: "inherit" } }}
    />
  );
}
