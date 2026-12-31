// The guild's island: one shared plan (houses, chests, regears, crafting list) for everyone who
// joined with the invite link. Leaders and officers change it, members look and mark their regear as
// picked up. Every change is a function on the plan: when somebody else saved in between, the newest
// plan is loaded and the change is made on that one again.
import { SPLIT_ACTIONS } from "../../../../api/_lib/lootSplits.js";
import { REGEAR_ACTIONS, fillRegears, freshDoc, inChest, isMine } from "../../../../api/_lib/regears.js";
import { api } from "./api.js";
import { ui } from "./state.js";

/** info: { id, name, city, role, members, code? } or null without one; doc: the shared plan. */
export const guild = { info: null, doc: null, v: 0, loaded: false };

export const canEdit = () => guild.info?.role === "leader" || guild.info?.role === "officer";
/** The regears that lie in a chest; a member looks after their own only. */
export const openRegears = () => (guild.doc?.rg ?? []).filter((r) => inChest(r) && (canEdit() || isMine(r, me())));

/** Puts what the server says about the guild in place; null = not in one. */
export function setGuild(answer) {
  const { info, doc, v } = answer ?? {};
  guild.info = info ?? null;
  guild.doc = info ? { ...freshDoc(), ...doc } : null;
  guild.v = v ?? 0;
  guild.loaded = true;
}
/** The same with the changes on top that the server does not have yet. */
export function putGuild(answer) {
  setGuild(answer);
  if (guild.doc) for (const change of waiting) make(change, guild.doc);
}
/** Asks the server something it answers with the guild as it is then. */
async function ask(request) {
  const { region } = ui;
  const answer = await request(region);
  if (region === ui.region) putGuild(answer);
  return guild.info;
}
/** Loads the guild's island of this server (null without one). */
export const loadGuild = () => ask(api.guild);
export function resetGuild() {
  clearTimeout(timer);
  waiting = [];
  Object.assign(guild, { info: null, doc: null, v: 0, loaded: false });
}

/** Creating, joining, leaving, roles. */
export async function guildDo(action, data = {}) {
  await sendAll();
  return ask((region) => api.guildDo({ region, action, ...data }));
}

const TRIES = 3;
/** Changes together in one request are cheaper: it goes out this long after the last one. */
const SAVE_AFTER_MS = 800;
const RETRY_AFTER_MS = 15000;
/** Made on the plan shown, not confirmed by the server yet. A new list for every guild shown. */
let waiting = [];
let timer = 0;
let running = null;
/** Called when a newer shared plan replaced the one on screen, or changes were not saved (yet). */
let onReplace = () => {};
let onFail = () => {};
export function watchGuild(replaced, failed) {
  onReplace = replaced;
  onFail = failed;
}

/** A change, and what it means for the regears: a piece brought to a chest is kept for who waits for it. */
function make(change, doc) {
  change(doc);
  fillRegears(doc);
}
/** Changes the shared plan now; the server gets it a moment later. The example island keeps it to itself. */
export function editGuild(change) {
  make(change, guild.doc);
  if (guild.info?.example) return;
  waiting.push(change);
  clearTimeout(timer);
  timer = setTimeout(sendGuild, SAVE_AFTER_MS);
}

/** Sends what is waiting (also when the page closes). */
export function sendGuild() {
  clearTimeout(timer);
  running ??= send().then((again) => {
    running = null;
    if (waiting.length) timer = setTimeout(sendGuild, again ?? SAVE_AFTER_MS);
  });
  return running;
}
/** Everything waiting has to be with the server before it changes the plan itself. */
async function sendAll() {
  if (running) await running;
  if (waiting.length) await sendGuild();
  if (waiting.length) throw new Error("No connection. Try again in a moment.");
}

/** One save; answers how long to wait before the next try when there was no connection. */
async function send() {
  const list = waiting;
  if (!list.length || !guild.doc) return;
  const { region } = ui;
  const shown = () => list === waiting; // the page may show another server by the time the answer comes
  let { doc, v } = guild;
  let sent = list.length;
  try {
    for (let i = 1; ; i++) {
      try {
        ({ v } = await api.guildSave({ region, v, data: doc }));
        break;
      } catch (error) {
        if (error.status !== 409 || i === TRIES) throw error;
        // somebody else saved: their plan, with our changes on top
        const { now } = error.body;
        if (shown()) {
          putGuild(now);
          onReplace();
          ({ doc, v } = guild);
          sent = list.length;
        } else {
          doc = { ...freshDoc(), ...now.doc };
          v = now.v;
          for (const change of list) make(change, doc);
        }
      }
    }
    if (!shown()) return;
    guild.v = v;
    list.splice(0, sent);
  } catch (error) {
    if (!shown()) return;
    if (!error.status || error.status === 429 || error.status >= 500) {
      onFail(`${error.message} Your last change is not saved yet.`);
      return RETRY_AFTER_MS;
    }
    // refused for good: back to what the server has
    list.length = 0;
    await loadGuild().catch(() => {});
    onFail(`${error.message} The last change was not saved.`);
  }
}

/**
 * The chest j of a place now, as a function that finds it in another version of the plan: somebody else may have
 * added or removed chests before it. Answers its number there, -1 when it is gone.
 */
export function chestRef(key, j) {
  const id = guild.doc?.st[key]?.chests[j]?.id;
  return (doc) => {
    const chests = doc.st[key]?.chests ?? [];
    return id ? chests.findIndex((c) => c.id === id) : j < chests.length ? j : -1;
  };
}

/** Who does something: the player, or "You" on the example island. */
export const me = () => {
  const { info } = guild;
  const found = info.members.find((m) => m.id === info.me) ?? { id: "", name: "" };
  return { id: found.id, name: found.name, lead: canEdit() };
};
/** Something the server does with the guild's plan by a rule of its own; on the example island the same rule runs right here. */
async function doRule(action, rules, what, data) {
  if (guild.info.example) {
    const doc = structuredClone(guild.doc);
    const { members } = guild.info;
    const done = [rules[what](doc, me(), { members, ...structuredClone(typeof data === "function" ? data() : data), now: Date.now() })].flat();
    guild.doc = doc;
    onReplace();
    return { example: true, id: done[0]?.id, n: done.length };
  }
  await sendAll();
  let did = {};
  await ask(async (region) => {
    const answer = await api.guildDo({ region, action, do: what, ...(typeof data === "function" ? data() : data) });
    did = answer.did ?? {};
    return answer;
  });
  onReplace();
  return did;
}
/** Loot splits: "save", "pay", "settle", "drop", "post" (api/_lib/splitDo.js). */
export const doSplit = (what, data = {}) => (guild.info.example && what === "post" ? Promise.resolve({ example: true }) : doRule("split", SPLIT_ACTIONS, what, data));
/**
 * Everything the server does about regears (api/_lib/regearDo.js): "ask", "yes", "no", "ready", "take", "craft"… Answers who was
 * reached. `data` may be a function, asked once everything before is saved. On the example island the same rules run right here.
 */
export const doRegear = (what, data = {}) => (guild.info.example && (what === "ping" || what === "list") ? Promise.resolve({ example: true }) : doRule("regear", REGEAR_ACTIONS, what, data));
/** Asks for a newer plan while the page is open; false when this one still is the newest. */
export async function lookGuild() {
  if (!guild.info || guild.info.example || waiting.length || running) return false;
  const { region } = ui;
  const { id } = guild.info;
  const { v } = guild;
  const answer = await api.guild(region, v);
  // something was saved, or another guild shown meanwhile
  if (answer.same || region !== ui.region || guild.info?.id !== id || guild.v !== v || waiting.length) return false;
  setGuild(answer);
  onReplace();
  return true;
}
