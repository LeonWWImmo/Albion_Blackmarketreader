// The messages of the Islands reminders this browser gets while the site is closed (Web Push,
// features/islands/core/device.js). They belong to one account, so they end when it signs out.

/** localStorage: "push|<account>|<day it was last told to the server>" or "tab"; nothing when off. */
export const NOTE_KEY = "bmr-islands-note";
export const PUSH_WORKER = "/sw.js";

/** Ends the messages on this browser; answers with the address they went to. */
export async function dropPush(): Promise<string | null> {
  localStorage.removeItem(NOTE_KEY);
  const worker = await navigator.serviceWorker?.getRegistration(PUSH_WORKER);
  const old = await worker?.pushManager?.getSubscription();
  if (!old) return null;
  await old.unsubscribe();
  return old.endpoint;
}

const TELL_MS = 3000;
/**
 * Signs out with `signOut` and ends the messages with it; never in its way. The server hears of it
 * first, while the token still counts, and once more when the player could not be signed out.
 */
export async function signOutPush(token: () => Promise<string | null>, signOut: () => Promise<void>): Promise<void> {
  if (!localStorage.getItem(NOTE_KEY)?.startsWith("push|")) return signOut();
  const device = await subscription();
  const access = device && (await token().catch(() => null));
  const tell = (body: object) =>
    fetch("/api/islands/remind-device", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${access}` },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(TELL_MS)
    }).catch(() => null);
  if (access) await tell({ endpoint: device?.endpoint, off: true });
  try {
    await signOut();
  } catch (error) {
    if (device && access) await tell(device.toJSON());
    throw error;
  }
  await dropPush().catch(() => null);
}
/** What this browser gets messages through while the site is closed, or null. */
async function subscription(): Promise<PushSubscription | null> {
  try {
    const worker = await navigator.serviceWorker.getRegistration(PUSH_WORKER);
    return (await worker?.pushManager.getSubscription()) ?? null;
  } catch {
    return null;
  }
}
