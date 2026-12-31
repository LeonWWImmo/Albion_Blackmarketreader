/// <reference types="vite/client" />
// Whether Islands shows. Off until its launch: no visitor finds the tool, its links, its part of /legal or the
// Discord channel it makes. In its own small file, because the side rail and the phone menu ask it on every page.

/** Turn this on for the launch (the other steps: "Islands launch" in CLAUDE.md). */
export const ISLANDS_OPEN = false;
const KEY = "bmr-islands-preview";

/**
 * Before the launch it shows on the dev server, and in a browser that once opened /islands?preview=1
 * (/islands?preview=0 hides it again). This only hides: the server answers whoever knows its addresses.
 */
export function islandsVisible(): boolean {
  if (ISLANDS_OPEN || import.meta.env.DEV) return true;
  try {
    const said = location.pathname === "/islands" ? new URLSearchParams(location.search).get("preview") : null;
    if (said === "1") localStorage.setItem(KEY, "1");
    if (said === "0") localStorage.removeItem(KEY);
    return localStorage.getItem(KEY) === "1";
  } catch {
    return false;
  }
}
