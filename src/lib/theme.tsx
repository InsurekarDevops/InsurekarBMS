"use client";

import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { usePathname } from "next/navigation";

type Theme = "light" | "dark";
const Ctx = createContext<{ theme: Theme; toggle: () => void } | null>(null);

/**
 * Routes that are always rendered light, even when the signed-in user has
 * chosen dark mode. The sign-in screen is designed light-only (its hero panel
 * is a fixed dark navy), so a dark `html` class would only break its contrast.
 * Keep this in sync with `THEME_BOOT_SCRIPT` in `src/app/layout.tsx`.
 */
const LIGHT_ONLY_ROUTES = ["/sign-in"];

export function isLightOnlyRoute(pathname: string | null | undefined) {
  if (!pathname) return false;
  return LIGHT_ONLY_ROUTES.some((route) => pathname === route || pathname.startsWith(`${route}/`));
}

function readStoredTheme(): Theme {
  const stored = window.localStorage.getItem("ib-theme");
  if (stored === "dark" || stored === "light") return stored;
  return window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
}

export function ThemeProvider({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const lightOnly = isLightOnlyRoute(pathname);
  const [theme, setTheme] = useState<Theme>("light");

  useEffect(() => {
    // Mirror the persisted preference into React state; the boot script in
    // `app/layout.tsx` already painted it, so this only feeds the toggle icon.
    setTheme(readStoredTheme());
  }, []);

  useEffect(() => {
    // Light-only routes (sign-in) ignore the preference; every other route
    // applies it, so signing in restores dark mode without a reload.
    // `usePathname()` can be null outside the App Router — leave the class
    // alone then, the boot script already painted the correct theme.
    if (!pathname) return;
    document.documentElement.classList.toggle("dark", !lightOnly && theme === "dark");
  }, [lightOnly, pathname, theme]);

  const toggle = () => {
    const next: Theme = theme === "dark" ? "light" : "dark";
    setTheme(next);
    localStorage.setItem("ib-theme", next);
  };

  return <Ctx.Provider value={{ theme, toggle }}>{children}</Ctx.Provider>;
}

export function useTheme() {
  const v = useContext(Ctx);
  if (!v) return { theme: "light" as Theme, toggle: () => {} };
  return v;
}
