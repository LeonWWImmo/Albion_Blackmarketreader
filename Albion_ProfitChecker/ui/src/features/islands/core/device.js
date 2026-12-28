// Messages of this browser. Signed in they come from the server (Web Push, public/sw.js), also with the
// page closed; without an account, or in a browser that can't do that, only from the open page.
import { api, signedIn } from "./api.js";

/** "push|<account>|<day it was last told to the server>" or "tab"; nothing when off. */
const KEY = "bmr-islands-note";
const WORKER = "/sw.js";

const read = () => (localStorage.getItem(KEY) ?? "").split("|");
export const allowed = () => ("Notification" in globalThis ? Notification.permission : "none");
/** "push", "tab" or "" (off) for this account (null = signed out: then only the open page can tell). */
export function deviceMode(user) {
  const [mode, who] = read();
  if (allowed() !== "granted" || !mode) return "";
  return mode === "push" && who === user ? "push" : "tab";
}
const today = () => new Date().toISOString().slice(0, 10);
const keep = (mode, user) => localStorage.setItem(KEY, mode === "push" ? `push|${user}|${today()}` : "tab");

const bytes = (b64) => Uint8Array.from(atob(b64.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));
const same = (a, b) => !!a && a.byteLength === b.length && new Uint8Array(a).every((x, i) => x === b[i]);

async function subscribe(worker, pushKey) {
  const key = bytes(pushKey);
  const old = await worker.pushManager.getSubscription();
  if (old && same(old.options.applicationServerKey, key)) return old;
  await old?.unsubscribe();
  return worker.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key });
}

/** Asks the browser and connects it; answers with the mode it is in now. Call it from a click. */
export async function deviceOn(user, pushKey) {
  if ((await Notification.requestPermission()) !== "granted") return "";
  let mode = "tab";
  try {
    await navigator.serviceWorker.register(WORKER);
    const worker = await navigator.serviceWorker.ready;
    if (user && pushKey && worker.pushManager) {
      await api.remind("device", (await subscribe(worker, pushKey)).toJSON());
      mode = "push";
    }
  } catch (error) {
    console.warn("Islands: messages only with the page open", error);
  }
  keep(mode, user);
  return mode;
}

export async function deviceOff() {
  localStorage.removeItem(KEY);
  const worker = await navigator.serviceWorker?.getRegistration(WORKER);
  const old = await worker?.pushManager?.getSubscription();
  if (!old) return;
  await old.unsubscribe();
  if (signedIn()) await api.remind("device", { endpoint: old.endpoint, off: true });
}

/** Once a day: tells the server this browser's address again, browsers change it now and then. */
export async function deviceCheck(user) {
  const [mode, who, day] = read();
  if (mode !== "push" || who !== user || day === today() || allowed() !== "granted") return;
  const worker = await navigator.serviceWorker?.getRegistration(WORKER);
  const now = await worker?.pushManager?.getSubscription();
  if (!now) return keep("tab");
  await api.remind("device", now.toJSON());
  keep("push", user);
}

/** Shows a message from the open page; false when this browser can't. */
export async function showNote(title, body, icon, tag = "islands") {
  // stays on screen until it is clicked or closed, and rings again for the same island
  const options = { body, icon, tag, renotify: true, requireInteraction: true, vibrate: [250, 120, 250, 120, 500], image: "/picture/islands/ready.jpg", data: { url: "/islands?reminders" } };
  try {
    const worker = await navigator.serviceWorker?.getRegistration(WORKER);
    if (worker) await worker.showNotification(title, options);
    else {
      const note = new Notification(title, options);
      note.onclick = () => (window.focus(), note.close());
    }
    return true;
  } catch {
    return false;
  }
}
