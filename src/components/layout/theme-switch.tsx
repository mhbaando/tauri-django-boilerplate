import { Monitor, Moon, Sun } from "lucide-react";
import { useEffect, useState } from "react";

import {
  applyTheme,
  getStoredTheme,
  setStoredTheme,
  THEME_CHANGE_EVENT,
  type Theme,
} from "@/lib/theme";
import { cn } from "@/lib/utils";

const OPTIONS: { value: Theme; label: string; icon: typeof Sun }[] = [
  { value: "light", label: "Light theme", icon: Sun },
  { value: "dark", label: "Dark theme", icon: Moon },
  { value: "system", label: "System theme", icon: Monitor },
];

export function TitleBarThemeSwitch() {
  const [theme, setTheme] = useState<Theme>(() => getStoredTheme());

  useEffect(() => {
    const syncTheme = () => setTheme(getStoredTheme());
    window.addEventListener(THEME_CHANGE_EVENT, syncTheme);
    const media = window.matchMedia("(prefers-color-scheme: dark)");
    const onSystemChange = () => {
      if (getStoredTheme() === "system") {
        applyTheme("system");
      }
    };
    media.addEventListener("change", onSystemChange);
    return () => {
      window.removeEventListener(THEME_CHANGE_EVENT, syncTheme);
      media.removeEventListener("change", onSystemChange);
    };
  }, []);

  const changeTheme = (next: Theme) => {
    setStoredTheme(next);
    setTheme(next);
  };

  return (
    <div
      role="group"
      aria-label="Appearance"
      className="hidden items-center gap-0.5 sm:flex"
    >
      {OPTIONS.map(({ value, label, icon: Icon }) => {
        const active = theme === value;
        return (
          <button
            key={value}
            type="button"
            aria-label={label}
            title={label}
            aria-pressed={active}
            onClick={() => changeTheme(value)}
            className={cn(
              "flex size-7 items-center justify-center rounded-full transition-all duration-150 outline-none focus-visible:ring-2 focus-visible:ring-ring/60 active:scale-95",
              active
                ? "bg-primary/12 text-primary shadow-[inset_0_0_0_1px_color-mix(in_oklch,var(--primary)_18%,transparent)]"
                : "text-muted-foreground/80 hover:bg-muted/65 hover:text-foreground",
            )}
          >
            <Icon size={13} strokeWidth={1.75} aria-hidden="true" />
          </button>
        );
      })}
    </div>
  );
}
