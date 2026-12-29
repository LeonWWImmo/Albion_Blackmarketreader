import { isRegionId } from "./regions";

/**
 * True when the visitor has never chosen a server region: nothing stored on this device, none on
 * the account, and none in the shared link they arrived with (only Crafting Calculator links
 * carry one). Every tool asks once on the first visit, whichever page that visit starts on;
 * otherwise a player on the other server silently sees the wrong prices.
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
