// Whether premium shows, and its words. Apart from premium.ts, which brings the sign-in code (46 KB) with
// it: the side rail and phone menu are part of every page, the landing page and guides included.

/**
 * On since the launch (was off before: visitors saw nothing of premium, account panel, /premium).
 * `localStorage["bmr-premium-preview"] = "1"` shows it for testing. This only hides: the server has
 * its own gate (PREMIUM_LAUNCHED / PREMIUM_TESTERS, api/billing.js).
 */
export const PREMIUM_OPEN = true;

/** The free trial on every premium call to action (server: TRIAL_DAYS in api/_lib/billing.js). */
export const TRIAL_CTA = "Try 3 days free";
/** The same for a guest, who signs in first. */
export const TRIAL_CTA_GUEST = "Sign in · 3 days free";

export function premiumVisible(): boolean {
  if (PREMIUM_OPEN) return true;
  try {
    return localStorage.getItem("bmr-premium-preview") === "1";
  } catch {
    return false;
  }
}
