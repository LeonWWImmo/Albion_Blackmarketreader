import { countRegionPick } from "./regionStats";
import { isRegionId, type RegionId } from "./regions";

/**
 * The server a new visitor most likely plays on, by the clock of their computer: the Americas, East Asia with
 * India and Oceania, everybody else Europe. Only what is shown until they pick one; everywhere the same, so no
 * page starts on another server than the one before. The head of the Blackmarket Flipper's page has the same
 * rule (vite.flipper.ts).
 */
export function likelyRegion(minutesBehindUtc = new Date().getTimezoneOffset()): RegionId {
  const hours = -minutesBehindUtc / 60;
  return hours <= -2 ? "us" : hours >= 5.5 ? "asia" : "eu";
}

/** The homepage shows the server and lets the visitor switch it: who goes on from there is not asked again. */
export function keepShownRegion(region: RegionId): void {
  try {
    if (isRegionId((localStorage.getItem("region") || "").toLowerCase())) return;
    localStorage.setItem("region", region);
  } catch {
    return; // storage blocked: the tool asks
  }
  countRegionPick(region);
}

/**
 * True when the visitor has never chosen a server region: nothing stored on this device, none on
 * the account, and none in the shared link they arrived with (only Crafting Calculator links
 * carry one). A tool opened directly (a search, a link) asks once; who comes from the homepage has
 * seen the server there (keepShownRegion). Otherwise a player on the other server silently sees the
 * wrong prices.
 */
export function needsRegionChoice(
  profileRegion?: string | null,
  /** Region carried by a shared link. Only the Crafting Calculator reads `?region=`, so only it
   *  passes one; elsewhere a `?region=` in the address must not skip the question. */
  linkRegion: string | null = null
): boolean {
  const valid = (value: string | null | undefined) => isRegionId(value);
  if (valid(profileRegion)) return false;
  try {
    if (valid((localStorage.getItem("region") || "").toLowerCase())) return false;
  } catch {
    // storage blocked: asking every visit is better than guessing
  }
  return !valid(linkRegion);
}
