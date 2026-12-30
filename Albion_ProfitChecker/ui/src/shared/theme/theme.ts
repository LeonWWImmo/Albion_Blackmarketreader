// The site's look: light, dark, or the city colours (paper.css). Kept in this browser; until somebody picks one, as the
// system has it. It stands on <html data-theme> while a tool is open; Islands and the pages around the tools have their own look.
import { useEffect, useLayoutEffect, useSyncExternalStore } from "react";
import "./paper.css";

export type Theme = "light" | "dark" | "city";
export const THEMES: readonly { id: Theme; name: string; note: string }[] = [
  { id: "light", name: "Light", note: "Paper and ink" },
  { id: "dark", name: "Dark", note: "Easy on the eyes" },
  { id: "city", name: "City", note: "Your crest's colour, and the city you pick in a tool" }
];

const KEY = "bmr-theme";
const listeners = new Set<() => void>();
const isTheme = (value: unknown): value is Theme => THEMES.some(({ id }) => id === value);

function stored(): Theme | null {
  try {
    const value = localStorage.getItem(KEY);
    return isTheme(value) ? value : null;
  } catch {
    return null;
  }
}
let picked: Theme | null = stored();

const system = (): Theme => (window.matchMedia?.("(prefers-color-scheme: light)").matches ? "light" : "dark");
export const currentTheme = (): Theme => picked ?? system();
/** Whether the player picked the look; else it is the system's. */
export const hasPickedTheme = () => picked !== null;
const changed = () => listeners.forEach((listener) => listener());

export function setTheme(theme: Theme) {
  picked = theme;
  try {
    localStorage.setItem(KEY, theme);
  } catch {
    // private mode: it stays for this visit
  }
  changed();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  // another tab, or the system
  const onStorage = (event: StorageEvent) => {
    if (event.key !== KEY) return;
    picked = stored();
    changed();
  };
  const media = window.matchMedia?.("(prefers-color-scheme: light)");
  window.addEventListener("storage", onStorage);
  media?.addEventListener?.("change", listener);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", onStorage);
    media?.removeEventListener?.("change", listener);
  };
}

export const useTheme = (): Theme => useSyncExternalStore(subscribe, currentTheme, () => "dark");

/** Pages with a look of their own (the same list in index.html, for the first paint). */
export const hasOwnLook = (pathname: string) => /^\/($|islands|premium|guides|login|account|community|legal)/.test(pathname);

/** Puts the look on the page; once, in App. */
export function useThemeOnPage(pathname: string) {
  const theme = useTheme();
  const on = !hasOwnLook(pathname);
  useLayoutEffect(() => {
    if (on) document.documentElement.dataset.theme = theme;
    else delete document.documentElement.dataset.theme;
  }, [theme, on]);
  // the browser's own bar on phones
  useEffect(() => {
    const meta = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
    if (!meta || !on) return;
    const before = meta.content;
    meta.content = getComputedStyle(document.body).backgroundColor;
    return () => {
      meta.content = before;
    };
  }, [theme, on]);
}
