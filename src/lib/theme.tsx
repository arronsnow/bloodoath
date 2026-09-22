import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";

export const THEMES = ["auto", "dark", "light"] as const;
export type Theme = (typeof THEMES)[number];

const STORAGE_KEY = "bo-theme";

function readStored(): Theme {
  try {
    const s = localStorage.getItem(STORAGE_KEY);
    if (s && (THEMES as readonly string[]).includes(s)) return s as Theme;
  } catch {
    /* private mode / blocked storage */
  }
  return "auto";
}

interface ThemeValue {
  theme: Theme;
  setTheme: (t: Theme) => void;
  cycleTheme: () => Theme;
}

const ThemeContext = createContext<ThemeValue | null>(null);

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [theme, setThemeState] = useState<Theme>(readStored);

  useEffect(() => {
    const el = document.documentElement;
    if (theme === "auto") el.removeAttribute("data-theme");
    else el.setAttribute("data-theme", theme);
    try {
      localStorage.setItem(STORAGE_KEY, theme);
    } catch {
      /* ignore */
    }
  }, [theme]);

  const setTheme = useCallback((t: Theme) => setThemeState(t), []);

  const cycleTheme = useCallback(() => {
    const next = THEMES[(THEMES.indexOf(theme) + 1) % THEMES.length];
    setThemeState(next);
    return next;
  }, [theme]);

  return <ThemeContext.Provider value={{ theme, setTheme, cycleTheme }}>{children}</ThemeContext.Provider>;
}

export function useTheme() {
  const ctx = useContext(ThemeContext);
  if (!ctx) throw new Error("useTheme must be used inside ThemeProvider");
  return ctx;
}
