// The silver view of the map: what lies in each building, the items in its chests and the silver.
import { EMPTY_HOUSE } from "../core/data.js";
import { storedIn } from "../core/calc.js";
import { fmt } from "../core/format.js";
import { S } from "../core/state.js";
import { places } from "./chestView.js";
import { line8, secI } from "./kit.js";

const BANK_IMG = "T1_SILVERBAG_NONTRADABLE";
const plural = (n, one) => `${n} ${one}${n === 1 ? "" : "s"}`;

export function storedHTML() {
  const by = new Map(storedIn(S.city).map((x) => [x.key, x]));
  const list = places()
    .map((h) => ({ ...h, ...by.get(h.key) }))
    .sort((a, b) => b.v - a.v);
  const sum = (k) => list.reduce((n, h) => n + h[k], 0);
  const line = (h) => {
    const parts = [h.chests.length ? plural(h.chests.length, "chest") : "", h.silver ? `${fmt(h.silver)} silver` : ""].filter(Boolean);
    return line8(h.key === "bank" ? BANK_IMG : EMPTY_HOUSE, h.n, parts.join(", ") || "Empty", `<b class="num">${h.v ? fmt(h.v) : ""}</b>`, h.key === "bank" ? "openBank()" : `selectSpot('farm',${h.i})`);
  };
  return `<div class="top8"><span class="city8">Silver</span><button class="tl8" data-click="setMapView('normal')">Back to the island</button></div>
  <div><div class="big8"><b>${fmt(sum("v"))}</b><span>stored in ${S.city}</span></div><div class="sub8">${fmt(sum("items"))} in chests, ${fmt(sum("silver"))} silver</div></div>
  <div>${secI("Buildings", "Items at today's market prices. Click a building to add chests or silver.")}<div class="lst">${list.map(line).join("")}</div></div>`;
}
