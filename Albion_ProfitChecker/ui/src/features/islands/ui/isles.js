// Whose isles lie around the player's own: the guild's, then guild mates and other players who let everyone visit,
// each with the island they planned. Loaded once per server, after the island stands.
import { api } from "../core/api.js";
import { spotIcon, spotName } from "../core/calc.js";
import { esc, fmt, icon } from "../core/format.js";
import { guild } from "../core/guild.js";
import { ui } from "../core/state.js";
import { avatarHTML } from "./avatar.js";

const MAX = 4;
/** Pictures on the card of an isle. */
const SHOWN = 8;
let others = [];
let loaded = "";

/** What grows and stands on an island, as pictures with how often. */
function contents(farm) {
  const sorts = new Map();
  for (const p of farm.filter(Boolean)) {
    const name = spotName(p);
    sorts.set(name, { p, n: (sorts.get(name)?.n ?? 0) + 1, name });
  }
  const list = [...sorts.values()].sort((a, b) => b.n - a.n);
  const more = list.length - SHOWN;
  return `<div class="ig9">${list.slice(0, SHOWN).map(({ p, n, name }) => `<span title="${esc(name)}"><img src="${icon(spotIcon(p), 64)}" alt="">${n > 1 ? n : ""}</span>`).join("")}${more > 0 ? `<em>+${more}</em>` : ""}</div>`;
}
/** One player's isle: the sign wears their picture, the card says what is on it. */
function isleOf({ id, n, v, look, isl }) {
  const name = esc(n);
  const where = isl ? `${isl.c}, level ${isl.lv}` : "";
  return { poi: "MATE", k: id, name, face: avatarHTML(look, n), isl, tip: `Owns ${fmt(v)}. Click to visit`, card: `<b>${name}</b><span>${[where, `owns ${fmt(v)}`].filter(Boolean).join(", ")}</span>${isl ? contents(isl.farm) : ""}<span>Click to visit</span>` };
}
function guildIsle() {
  const { info, doc } = guild;
  if (!info) return { poi: "GUILD", name: "Guild island", tip: "Shared chests and regears. Click to start" };
  return { poi: "GUILD", name: esc(info.name), tip: "Click to visit", isl: { c: info.city, lv: 6, farm: doc.farm.map((p) => p && { type: "house", t: 8 }) } };
}
export const isles = () => [guildIsle(), ...others.map(isleOf)];

/** Loads who else is around, again when the player joined or left a guild. */
export async function loadIsles() {
  const key = `${ui.region}|${guild.info?.id ?? ""}`;
  if (key === loaded) return;
  loaded = key;
  try {
    const [mates, open] = await Promise.all([guild.info && !guild.info.example ? api.ranking(ui.region, "guild") : { rows: [] }, api.near(ui.region)]);
    const seen = new Set(mates.rows.filter((x) => x.me).map((x) => x.id));
    const list = [...mates.rows.filter((x) => x.open), ...open.rows].filter((x) => !seen.has(x.id) && seen.add(x.id)).slice(0, MAX);
    // the ranking does not say what guild mates planned
    const full = await Promise.all(list.map(async (x) => (x.isl ? x : { ...x, isl: await api.island(x.id).then((d) => d.islands[0], () => null) })));
    if (key !== loaded) return;
    others = full;
    ui.view?.sync();
  } catch {
    if (key === loaded) loaded = ""; // nobody around for now
  }
}
export function resetIsles() {
  others = [];
  loaded = "";
}
