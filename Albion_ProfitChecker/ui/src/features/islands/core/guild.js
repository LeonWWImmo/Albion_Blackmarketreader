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
/** Loads the guild's island of this server (null without one). */
export async function loadGuild(region = ui.region) {
  setGuild(await api.guild(region));
  return guild.info;
}
export function resetGuild() {
  clearTimeout(timer);
  waiting = [];
  Object.assign(guild, { info: null, doc: null, v: 0, loaded: false });
}

/** Creating, joining, leaving, roles: the server answers with the guild as it is then. */
export async function guildDo(action, data = {}) {
  setGuild(await api.guildDo({ region: ui.region, action, ...data }));
  return guild.info;
}

const TRIES = 3;
/** Changes together in one request are cheaper: it goes out this long after the last one. */
const SAVE_AFTER_MS = 800;
/** Made on the plan shown, not confirmed by the server yet. */
let waiting = [];
let timer = 0;
let sending = false;
/** Called when a newer shared plan replaced the one on screen, or a change could not be saved. */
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
export async function sendGuild() {
  clearTimeout(timer);
  if (sending || !waiting.length || !guild.doc) return;
  sending = true;
  const region = ui.region;
  const sent = waiting.length;
  try {
    for (let i = 1; ; i++) {
      try {
        const { v } = await api.guildSave({ region, v: guild.v, data: guild.doc });
        guild.v = v;
        break;
      } catch (error) {
        if (error.status !== 409 || i === TRIES) throw error;
        // somebody else saved: their plan, with our changes on top
        setGuild(error.body.now);
        for (const change of waiting) change(guild.doc);
        onReplace();
      }
    }
    waiting = waiting.slice(sent);
  } catch (error) {
    waiting = [];
    onFail(error.message);
  }
  sending = false;
  if (waiting.length) timer = setTimeout(sendGuild, SAVE_AFTER_MS);
}

/** A member (or officer) marks a regear as picked up, or not after all. */
export async function takeRegear(id, on) {
  if (guild.info.example) {
    const { by, ...regear } = guild.doc.rg.find((r) => r.id === id);
    guild.doc.rg = guild.doc.rg.map((r) => (r.id === id ? { ...regear, st: on ? "taken" : "open", tk: Date.now() } : r));
    return onReplace();
  }
  setGuild(await api.guildDo({ region: ui.region, action: "take", id, on }));
  onReplace();
}
