// Whose isles lie around the player's own: the guild's, then guild mates and other players who let
// everyone visit. Loaded once per server, after the island stands.
import { api } from "../core/api.js";
import { esc, fmt } from "../core/format.js";
import { guild } from "../core/guild.js";
import { ui } from "../core/state.js";

const MAX = 4;
let others = [];
let loaded = "";

export const isles = () => [
  { poi: "GUILD", name: guild.info ? esc(guild.info.name) : "Guild island", tip: guild.info ? "Click to visit" : "Shared chests and regears. Click to start" },
  ...others.map((x) => ({ poi: "MATE", k: x.id, name: esc(x.n), tip: `Island worth ${fmt(x.v)}. Click to visit` }))
];

/** Loads who else is around, again when the player joined or left a guild. */
export async function loadIsles() {
  const key = `${ui.region}|${guild.info?.id ?? ""}`;
  if (key === loaded) return;
  loaded = key;
  try {
    const [mates, open] = await Promise.all([guild.info && !guild.info.example ? api.ranking(ui.region, "guild") : { rows: [] }, api.near(ui.region)]);
    if (key !== loaded) return;
    const own = mates.rows.find((x) => x.me)?.id;
    const seen = new Set([own]);
    others = [...mates.rows.filter((x) => x.open), ...open.rows].filter((x) => !seen.has(x.id) && seen.add(x.id)).slice(0, MAX);
    ui.view?.sync();
  } catch {
    loaded = ""; // nobody around for now
  }
}
export function resetIsles() {
  others = [];
  loaded = "";
}
