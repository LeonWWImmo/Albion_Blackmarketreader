// Keeps the plan with the player's account: the browser's copy is what the tool works with, a signed-in
// player's goes to the server a few seconds after the last change. On another device the newer one is
// taken; when both changed since they last met, the player picks.
import { api, signedIn } from "./api.js";
import { setGuild } from "./guild.js";
import { S, flushSave, loadPlan, onSave, planAt, planText, storePlan, ui } from "./state.js";

const PUSH_AFTER_MS = 5000;
const seenKey = (region) => `bmr-islands-sync:${region}`;

let user = null;
let timer = 0;
let sent = "";
/** Nothing is sent before the account's copy was looked at. */
let ready = false;

/** When this account's copy and the browser's were last the same (0 = never). */
function lastMet() {
  const [who, at] = (localStorage.getItem(seenKey(ui.region)) ?? "").split("|");
  return who === user ? +at : 0;
}
function met(at) {
  localStorage.setItem(seenKey(ui.region), `${user}|${at}`);
  sent = planText();
  ready = true;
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
export async function startSync(userId, leave) {
  user = userId;
  ready = false;
  const region = ui.region;
  const base = lastMet();
  const { saved, guild } = await api.mine(region, planned(JSON.parse(planText())) ? base : 0);
  if (region !== ui.region || user !== userId) return "same";
  setGuild(guild);
  const at = planAt();
  const here = JSON.parse(planText());
  if (!saved) {
    ready = true;
    if (planned(here)) schedule();
    return "same";
  }
  if (at > base && planned(here) && saved.at > base && JSON.stringify(saved.data) !== planText())
    return {
      at: saved.at,
      pick(side) {
        leave();
        if (side === "account") return takeSaved(saved);
        ready = true;
        schedule();
      }
    };
  if (saved.data && (saved.at > base || !planned(here))) {
    if (JSON.stringify(saved.data) === planText()) {
      met(saved.at);
      return "same";
    }
    leave();
    takeSaved(saved);
    return "taken";
  }
  met(saved.at);
  if (at > base) {
    sent = "";
    schedule();
  }
  return "same";
}
export function stopSync() {
  clearTimeout(timer);
  user = null;
  ready = false;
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
  const text = planText();
  if (!user || !ready || !signedIn() || text === sent) return;
  const { region } = ui;
  const who = user;
  const { at } = await api.save({ region, name: S.shareName || "", look: S.look || "private", data: JSON.parse(text) });
  if (region !== ui.region || who !== user) return; // the page went on without waiting
  // the server's clock counts: the same time on both sides, a later one for what changed meanwhile
  storePlan(JSON.parse(planText()), planText() === text ? at : Math.max(planAt(), at + 1));
  met(at);
  sent = text;
}
