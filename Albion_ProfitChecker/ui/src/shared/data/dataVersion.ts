// Newer prices without a second reload, and nothing loaded twice: every daily price file has a version
// (its content's hash, vite.dataVersions.ts). The page's HTML brings the list, a file is asked for by
// its version, so a reload always has the newest one and an unchanged file comes from the browser's
// cache. A page left open looks at the list again (/data/versions.json, a few hundred bytes) when the
// player comes back to it, and loads only what changed.
import { useSyncExternalStore } from "react";

type Versions = Record<string, string>;

declare global {
  interface Window {
    /** "data/crafting-results-eu.json" -> version; missing without a build's or dev server's HTML */
    __data?: Versions;
  }
}

/** Coming back to the page: the list is looked at again when the last look is this old. */
export const ON_RETURN_MS = 5 * 60_000;
/** A page that stays in view looks this often. */
export const IN_VIEW_MS = 15 * 60_000;

let versions: Versions = (typeof window !== "undefined" && window.__data) || {};
let lookedAt = Date.now();
let looking = false;
let watching = false;
const listeners = new Set<() => void>();

const nameOf = (path: string) => path.replace(/^\//, "");

/** The address of a daily file ("/data/materials-eu.json") with its version. */
export function dataUrl(path: string): string {
  const version = versions[nameOf(path)];
  return version ? `${path}?v=${version}` : path;
}

export const fetchData = (path: string) => fetch(dataUrl(path));

async function look() {
  if (looking) return;
  looking = true;
  try {
    const res = await fetch("/data/versions.json", { cache: "no-cache" });
    const next = res.ok ? ((await res.json()) as Versions) : null;
    if (!next || typeof next !== "object") return;
    lookedAt = Date.now();
    if (JSON.stringify(next) === JSON.stringify(versions)) return;
    versions = next;
    listeners.forEach((tell) => tell());
  } catch {
    // no network yet (a laptop that just woke up): the next minute tries again
  } finally {
    looking = false;
  }
}

function lookWhenOlder(than: number) {
  if (document.visibilityState === "visible" && Date.now() - lookedAt > than) void look();
}

function watch() {
  if (watching || !window.__data) return;
  watching = true;
  document.addEventListener("visibilitychange", () => lookWhenOlder(ON_RETURN_MS));
  window.addEventListener("pageshow", () => lookWhenOlder(ON_RETURN_MS));
  window.setInterval(() => lookWhenOlder(IN_VIEW_MS), 60_000);
}

function subscribe(tell: () => void) {
  watch();
  listeners.add(tell);
  return () => {
    listeners.delete(tell);
  };
}

/** The versions of these files as one text: an effect that loads them takes it as a dependency and runs again when one is new. */
export function useDataVersion(...paths: string[]): string {
  return useSyncExternalStore(subscribe, () => paths.map((path) => versions[nameOf(path)] ?? "").join());
}
