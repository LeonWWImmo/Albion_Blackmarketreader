// Counts which server region the visitors play on (api/stats.js): each page load of the live site
// once, with the region already stored in this browser, and each first-visit region choice. Sends
// only the region: nothing is stored for it and nothing identifies the visitor. Bots, headless
// browsers (our own tests) and every other host (local, previews) are not counted.
import { isAutomated } from "../errorReporter";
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

function send(region: RegionId, pick: boolean): void {
  const body = JSON.stringify({ region, pick });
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
