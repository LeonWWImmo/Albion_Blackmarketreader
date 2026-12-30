// The site's look: light, dark, or the colours of one city (paper.css). Kept in this browser; until somebody picks one, as
// the browser has it ("auto" = asked, and left at that). The city is picked once and stays: no tool changes it. It stands on <html data-theme> while a tool is open; Islands and the pages around the tools have their own look.
import { useEffect, useLayoutEffect, useSyncExternalStore } from "react";
import { FACTIONS, factionFromAvatar } from "./factions";
import "./paper.css";

export type Theme = "light" | "dark" | "city";
export const THEMES: readonly { id: Theme; name: string; note: string }[] = [
  { id: "light", name: "Light", note: "Paper and ink" },
  { id: "dark", name: "Dark", note: "Easy on the eyes" },
  { id: "city", name: "City", note: "Dark, with a touch of your city's colour" }
];

const KEY = "bmr-theme";
const CITY_KEY = "bmr-theme-city";
/** The cities of the city look, by name. */
export const LOOK_CITIES: readonly string[] = FACTIONS.map(({ name }) => name);
const listeners = new Set<() => void>();
const isTheme = (value: unknown): value is Theme => THEMES.some(({ id }) => id === value);

function read(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}
function write(key: string, value: string) {
  try {
    localStorage.setItem(key, value);
  } catch {
    // private mode: it stays for this visit
  }
}
const stored = (): Theme | null => {
  const value = read(KEY);
  return isTheme(value) ? value : null;
};
/** The picked city; before that the crest of who picked one in the old design. */
const storedCity = (): string => {
  const value = read(CITY_KEY);
  return value && LOOK_CITIES.includes(value) ? value : factionFromAvatar(read("avatar"))?.name ?? "Lymhurst";
};
let picked: Theme | null = stored();
let asked = picked !== null || read(KEY) === "auto";
let city = storedCity();

const system = (): Theme => (window.matchMedia?.("(prefers-color-scheme: light)").matches ? "light" : "dark");
export const currentTheme = (): Theme => picked ?? system();
export const currentLookCity = (): string => city;
/** Whether the player answered the question for the look, also with "leave it as it is". */
export const wasAskedForLook = () => asked;
/** Whether the player picked the look; else it is the browser's. */
export const hasPickedTheme = () => picked !== null;
const changed = () => listeners.forEach((listener) => listener());

export function setTheme(theme: Theme) {
  picked = theme;
  asked = true;
  write(KEY, theme);
  if (theme === "city") write(CITY_KEY, city);
  changed();
}

export function setLookCity(name: string) {
  city = name;
  setTheme("city");
}

/** The answer of somebody who picked nothing: the look keeps following the browser. */
export function keepLook() {
  if (picked) return;
  asked = true;
  write(KEY, "auto");
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  // another tab, or the system
  const onStorage = (event: StorageEvent) => {
    if (event.key !== KEY && event.key !== CITY_KEY) return;
    picked = stored();
    city = storedCity();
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
export const useLookCity = (): string => useSyncExternalStore(subscribe, currentLookCity, () => "Lymhurst");

/** Pages with a look of their own (the same list in index.html, for the first paint). */
export const hasOwnLook = (pathname: string) => /^\/islands/.test(pathname);

/** Puts the look on the page; once, in App. */
export function useThemeOnPage(pathname: string) {
  const theme = useTheme();
  const at = useLookCity();
  const on = !hasOwnLook(pathname);
  useLayoutEffect(() => {
    const { dataset } = document.documentElement;
    if (on) dataset.theme = theme;
    else delete dataset.theme;
    if (on && theme === "city") dataset.lookCity = at;
    else delete dataset.lookCity;
  }, [theme, at, on]);
  // the browser's own bar on phones
  useEffect(() => {
    const meta = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
    if (!meta || !on) return;
    const before = meta.content;
    meta.content = getComputedStyle(document.body).backgroundColor;
    return () => {
      meta.content = before;
    };
  }, [theme, at, on]);
}
