// Keeps the plan with the player's account: the browser's copy is what the tool works with, a signed-in
// player's goes to the server a few seconds after the last change. On another device the newer one is
// taken; when both changed since they last met, the player picks. Every save names the plan it was made
// from, so one changed somewhere else in the meantime is never overwritten (409, then the same question).
import { api, signedIn } from "./api.js";
import { putGuild } from "./guild.js";
import { S, flushSave, loadPlan, onSave, planAt, planText, sameContent, storePlan, ui } from "./state.js";

const PUSH_AFTER_MS = 5000;
const seenKey = (region) => `bmr-islands-sync:${region}`;

let user = null;
let timer = 0;
/** Nothing is sent before the account's copy was looked at. */
let ready = false;
/** The server's time of the plan both sides last had in common; the browser's is later when it changed since. */
let base = 0;
/** The save on its way, and the plan of one that got no answer: the server may have it all the same. */
let sending = null;
let unsure = "";
let onClash = () => {};
/** Calls back when a save was refused because the plan was changed somewhere else: then call resync(). */
export function watchSync(clash) {
  onClash = clash;
}

/** When this account's copy and the browser's were last the same (0 = never). */
function lastMet() {
  const [who, at] = (localStorage.getItem(seenKey(ui.region)) ?? "").split("|");
  return who === user ? +at : 0;
}
function remember(region, who, at) {
  try {
    localStorage.setItem(seenKey(region), `${who}|${at}`);
  } catch {
    // storage full: this page still knows
  }
}
function met(at) {
  base = at;
  ready = true;
  remember(ui.region, user, at);
}
/** Marks the browser's plan as changed since the account's of this time, and sends it soon. */
function sendOver(at) {
  storePlan(JSON.parse(planText()), Math.max(planAt(), at + 1));
  met(at);
  schedule();
}

const planned = (d) => [d, ...(d.s?.chars ?? []).map((c) => c.d)].some((x) => Object.values(x?.P ?? {}).some((p) => p?.farm?.some(Boolean)));

/** The account's plan takes the place of the browser's. */
function takeSaved({ data, at }) {
  storePlan(data, at);
  loadPlan(ui.region);
  met(at);
}

/**
 * Starts for a signed-in player. Answers "same", "taken" (another plan is in place now) or
 * { at, pick } when both sides changed: call pick("account") or pick("browser"). `leave` runs before
 * another plan is put in place (somebody else's island could be open).
 */
export async function startSync(userId, leave, from) {
  user = userId;
  ready = false;
  clearTimeout(timer);
  const { region } = ui;
  const common = from ?? lastMet();
  const { saved, guild } = await api.mine(region, planned(JSON.parse(planText())) ? common : 0);
  if (region !== ui.region || user !== userId) return "same";
  putGuild(guild);
  flushSave();
  const here = JSON.parse(planText());
  if (!saved) {
    base = 0;
    ready = true;
    if (planned(here)) schedule();
    return "same";
  }
  const { data, at } = saved;
  if (data && sameContent(data, here)) {
    storePlan(here, at);
    met(at);
    return "same";
  }
  const changed = planAt() > common;
  const ours = !!data && !!unsure && sameContent(data, JSON.parse(unsure));
  if (data && !ours && (at > common || (!changed && !planned(here)))) {
    if (changed && planned(here))
      return {
        at,
        pick(side) {
          leave();
          if (side === "account") takeSaved(saved);
          else sendOver(at);
        }
      };
    leave();
    takeSaved(saved);
    return "taken";
  }
  if (changed) sendOver(at);
  else met(at);
  return "same";
}
/** Looks at the account's copy again after a refused save. */
export const resync = (leave) => startSync(user, leave, base);

/** The signed-in player whose plan is in place and up to date here, or null. */
export const syncedUser = () => (ready ? user : null);

export function stopSync() {
  clearTimeout(timer);
  user = null;
  ready = false;
  base = 0;
}

function schedule() {
  if (!user || !ready) return;
  clearTimeout(timer);
  timer = setTimeout(() => void pushNow().catch(() => {}), PUSH_AFTER_MS);
}
onSave(schedule);

/** Sends the plan now when it changed since the last time. */
export async function pushNow() {
  clearTimeout(timer);
  flushSave();
  if (sending) {
    await sending.catch(() => {});
    return pushNow();
  }
  if (!user || !ready || !signedIn() || planAt() <= base) return;
  sending = push().finally(() => (sending = null));
  return sending;
}
async function push() {
  const { region } = ui;
  const who = user;
  const sentAt = planAt();
  const here = () => region === ui.region && who === user;
  const text = planText();
  let at;
  try {
    ({ at } = await api.save({ region, base, name: S.shareName || "", look: S.look || "private", data: JSON.parse(text) }));
    unsure = "";
  } catch (error) {
    if (error.status !== 409) {
      unsure = text;
      throw error;
    }
    if (here()) {
      ready = false;
      onClash();
    }
    return;
  }
  if (!here()) return remember(region, who, at); // the page went on without waiting
  // the server's clock counts: the same time on both sides, a later one for what changed meanwhile
  storePlan(JSON.parse(planText()), planAt() === sentAt ? at : Math.max(planAt(), at + 1));
  met(at);
}
