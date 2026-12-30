// Counts which server region the visitors play on (api/stats.js): each page load of the live site
// once, with the region already stored in this browser, and each first-visit region choice. Sends
// only the region: nothing is stored for it and nothing identifies the visitor. Bots, headless
// browsers (our own tests) and every other host (local, previews) are not counted.
// Once a week the same request also says which look (light, dark, city) this browser uses.
import { isAutomated } from "../errorReporter";
import { currentTheme, hasPickedTheme, wasAskedForLook } from "../theme/theme";
import { parseRegion, type RegionId } from "./regions";

const ENDPOINT = "/api/stats";
const LIVE_HOST = "blackmarketreader.com";

type Browser = { host: string; agent: string; webdriver: boolean; storedRegion: () => string | null };

const browser = (): Browser => ({
  host: location.hostname,
  agent: navigator.userAgent,
  webdriver: navigator.webdriver === true,
  storedRegion: () => localStorage.getItem("region")
});

let counted = false;

/** Forgets this page load's count (for tests). */
export function resetRegionCount(): void {
  counted = false;
}

export const countsHere = (b: Pick<Browser, "host" | "agent" | "webdriver">): boolean =>
  b.host === LIVE_HOST && !b.webdriver && !isAutomated(b.agent);

const LOOK_KEY = "bmr-look-week";

/** The look this browser's player picked, once in every week (from Monday, UTC); else nothing. */
export function lookOfWeek(now = Date.now()): { look: string; own: boolean } | null {
  // not asked yet: the answer counts, not the system's look
  if (!wasAskedForLook()) return null;
  // 1970-01-05 was a Monday
  const week = String(Math.floor((now / 864e5 - 4) / 7));
  try {
    if (localStorage.getItem(LOOK_KEY) === week) return null;
    localStorage.setItem(LOOK_KEY, week);
  } catch {
    return null; // without a memory it would count on every page load
  }
  return { look: currentTheme(), own: hasPickedTheme() };
}

function send(region: RegionId, pick: boolean): void {
  // a first visit picks its look only after its region: it is asked from the second page load on
  const body = JSON.stringify({ region, pick, ...(pick ? null : lookOfWeek()) });
  try {
    if (!navigator.sendBeacon?.(ENDPOINT, new Blob([body], { type: "application/json" }))) {
      void fetch(ENDPOINT, { method: "POST", body, headers: { "Content-Type": "application/json" }, keepalive: true }).catch(() => {});
    }
  } catch {
    // counting must never break the page
  }
}

/** This page load, once. A first visit has no region yet: its choice is counted by countRegionPick. */
export function countVisit(b: Browser = browser()): void {
  if (counted || !countsHere(b)) return;
  let region: RegionId | null = null;
  try {
    region = parseRegion(b.storedRegion());
  } catch {
    return; // storage blocked
  }
  if (!region) return;
  counted = true;
  send(region, false);
}

/** A first-visit region choice: a new player on that server, and this page load's visit. */
export function countRegionPick(region: RegionId, b: Browser = browser()): void {
  if (counted || !countsHere(b)) return;
  counted = true;
  send(region, true);
}
