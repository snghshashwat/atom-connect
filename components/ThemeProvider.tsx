"use client";

import { createContext, useCallback, useContext, useEffect, useState } from "react";

export type Theme = "dark" | "light";

interface Ctx {
  theme: Theme;
  mounted: boolean;
  setTheme: (t: Theme) => void;
  toggle: () => void;
}

const ThemeContext = createContext<Ctx | null>(null);

const STORAGE_KEY = "atom-theme";

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  // IMPORTANT: SSR and the first client render must produce identical HTML.
  // The theme-init script (loaded from /public/atom-theme-init.js) already
  // set data-theme on <html> before paint, so the visible theme is correct.
  // React's initial state stays "dark" to match SSR; we reconcile to the real
  // theme inside useEffect, AFTER hydration has matched.
  const [theme, setThemeState] = useState<Theme>("dark");
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    // Reconcile React state with the DOM attribute the pre-paint script set.
    // Setting state in an effect is the canonical pattern for "hydrate then
    // sync with browser-only data" — the alternative would cause SSR/CSR
    // markup divergence.
    const domTheme = document.documentElement.getAttribute("data-theme");
    if (domTheme === "light" || domTheme === "dark") {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setThemeState(domTheme);
    }
    setMounted(true);
  }, []);

  useEffect(() => {
    if (!mounted) return;
    document.documentElement.setAttribute("data-theme", theme);
    document.documentElement.classList.add("theme-ready");
    try {
      localStorage.setItem(STORAGE_KEY, theme);
    } catch {
      /* ignore */
    }
  }, [theme, mounted]);

  const setTheme = useCallback((t: Theme) => setThemeState(t), []);
  const toggle = useCallback(
    () => setThemeState((t) => (t === "dark" ? "light" : "dark")),
    [],
  );

  return (
    <ThemeContext.Provider value={{ theme, mounted, setTheme, toggle }}>{children}</ThemeContext.Provider>
  );
}

export function useTheme(): Ctx {
  const ctx = useContext(ThemeContext);
  if (!ctx) {
    // Safe default when used outside a provider (e.g. during SSR-only render).
    return {
      theme: "dark",
      mounted: false,
      setTheme: () => {},
      toggle: () => {},
    };
  }
  return ctx;
}
