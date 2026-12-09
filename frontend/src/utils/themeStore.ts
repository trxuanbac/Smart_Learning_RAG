import { useSyncExternalStore } from "react";

export type ThemeMode = "light" | "dark";

const STORAGE_KEY = "smart-learning-rag.theme";
const listeners = new Set<() => void>();

function readInitialTheme(): ThemeMode {
  if (typeof window === "undefined") return "light";
  try {
    const stored = window.localStorage.getItem(STORAGE_KEY);
    if (stored === "dark" || stored === "light") return stored;
  } catch {
    /* Ignore storage restrictions in private contexts. */
  }
  return "light";
}

let currentTheme: ThemeMode = readInitialTheme();

function applyDomTheme(mode: ThemeMode) {
  if (typeof document === "undefined") return;
  document.documentElement.dataset.theme = mode;
  document.documentElement.style.colorScheme = mode;
}

applyDomTheme(currentTheme);

export const themeStore = {
  get(): ThemeMode {
    return currentTheme;
  },
  set(next: ThemeMode) {
    if (currentTheme === next) return;
    currentTheme = next;
    applyDomTheme(next);
    try {
      window.localStorage.setItem(STORAGE_KEY, next);
    } catch {
      /* Storage may be unavailable. */
    }
    listeners.forEach((listener) => listener());
  },
  toggle() {
    themeStore.set(currentTheme === "dark" ? "light" : "dark");
  },
  subscribe(listener: () => void) {
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  },
};

export function useTheme() {
  const theme = useSyncExternalStore(
    themeStore.subscribe,
    themeStore.get,
    () => "light" as ThemeMode,
  );
  return {
    theme,
    isDark: theme === "dark",
    setTheme: themeStore.set,
    toggleTheme: themeStore.toggle,
  };
}
