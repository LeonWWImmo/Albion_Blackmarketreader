// The guild's island: one shared plan (houses, chests, regears, crafting list) for everyone who
// joined with the invite link. Leaders and officers change it, members look and mark their regear as
// picked up. Every change is a function on the plan: when somebody else saved in between, the newest
// plan is loaded and the change is made on that one again.
import { api } from "./api.js";
import { ui } from "./state.js";

/** info: { id, name, city, role, members, code? } or null without one; doc: the shared plan. */
export const guild = { info: null, doc: null, v: 0, loaded: false };

export const SET_LISTS = [
  { n: "Tank", items: ["Elder's Mace|0", "Elder's Shield|0", "Elder's Soldier Helmet|0", "Elder's Guardian Armor|0", "Elder's Soldier Boots|0"] },
  { n: "Healer", items: ["Elder's Great Holy Staff|0", "Elder's Cleric Cowl|0", "Elder's Cleric Robe|0", "Elder's Scholar Sandals|0"] },
  { n: "DPS", items: ["Elder's Great Fire Staff|0", "Elder's Assassin Hood|0", "Elder's Mercenary Jacket|0", "Elder's Mercenary Shoes|0"] }
];
/** The first plan of a new guild island: four houses to put chests in. */
export const freshDoc = () => ({
  farm: ["Regears", "Weapons", "Armor", "Materials"].map((n) => ({ type: "house", t: 8, lab: null, n })),
  st: {},
  rg: [],
  sets: structuredClone(SET_LISTS),
  craft: {},
  id: 1
});

export const canEdit = () => guild.info?.role === "leader" || guild.info?.role === "officer";
export const openRegears = () => (guild.doc?.rg ?? []).filter((r) => r.st !== "taken");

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
  if (guild.doc) for (const change of waiting) change(guild.doc);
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

/** Changes the shared plan now; the server gets it a moment later. */
export function editGuild(change) {
  change(guild.doc);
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
          for (const change of list) change(doc);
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

/** A member (or officer) marks a regear as picked up, or not after all. */
export async function takeRegear(id, on) {
  if (guild.info.example) {
    const { by, ...regear } = guild.doc.rg.find((r) => r.id === id);
    guild.doc.rg = guild.doc.rg.map((r) => (r.id === id ? { ...regear, st: on ? "taken" : "open", tk: Date.now() } : r));
    return onReplace();
  }
  await sendAll();
  await ask((region) => api.guildDo({ region, action: "take", id, on }));
  onReplace();
}
