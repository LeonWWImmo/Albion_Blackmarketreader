// Looking at somebody else's island, or the guild's: it takes the place of the player's own until
// they go back. Nothing is stored while one is visiting.
import { islandTotals, plotValue, spotName } from "../core/calc.js";
import { api } from "../core/api.js";
import { big, esc, signed } from "../core/format.js";
import { guild, resetGuild } from "../core/guild.js";
import { LV, P, S, ST, TIMERS, flushSave, inGuild, spots, ui } from "../core/state.js";
import { register } from "./actions.js";
import { clearSel, redraw, renderAll, setTab } from "./app.js";
import { leaveCv } from "./chestView.js";
import { guildHTML } from "./guild.js";
import { $, closeDr, layer, line8, link8, spotHead, toast } from "./kit.js";
import { travel } from "./sea.js";
import { renderHeat, renderNav } from "./view.js";

const BY_CITY = [P, LV, TIMERS, ST];

/** Puts one of the visited islands on screen; the own one of that city waits in `prev`. */
export function showVisit(j = 0) {
  const { d, prev } = ui.visit;
  if (prev.kept) putBack(prev.kept);
  const isl = d.islands[j];
  prev.kept = { c: isl.c, was: BY_CITY.map((o) => o[isl.c]) };
  ui.visit.j = j;
  P[isl.c] = spots(isl.c, isl);
  LV[isl.c] = Math.max(1, Math.min(6, isl.lv || 1));
  TIMERS[isl.c] = {};
  ST[isl.c] = isl.st ?? {};
  S.city = isl.c;
}
function putBack({ c, was }) {
  BY_CITY.forEach((o, i) => (was[i] === undefined ? delete o[c] : (o[c] = was[i])));
}

/** d: { n (name), islands: [{ c, lv, farm, small }], hall, guild? } */
export function enterVisit(d) {
  if (ui.visit) exitVisit();
  flushSave();
  leaveCv();
  closeDr();
  ui.visit = { d, j: 0, prev: { city: S.city, heat: S.heat, kept: null } };
  showVisit(0);
  clearSel();
  S.heat = null;
  ui.view?.setHeat(null);
  renderHeat();
  ui.root.classList.add("visiting");
  ui.root.classList.toggle("nochest", !d.guild);
  if (S.tab !== "island" && d.guild) setTab("island");
  renderNav();
  layer("visitBar", "float vis8", $("#view-island")).innerHTML = `<span>You are on <b>${esc(d.n)}${d.guild ? "" : "'s island"}</b></span><button class="btn primary" data-click="goHome()">Back to my island</button>`;
  redraw();
}

export function exitVisit() {
  if (!ui.visit) return;
  const { prev } = ui.visit;
  leaveCv();
  putBack(prev.kept);
  ui.visit = null;
  S.city = prev.city;
  S.heat = prev.heat;
  clearSel();
  ui.view?.setHeat(S.heat);
  renderHeat();
  if (guild.info?.example) resetGuild();
  ui.root.classList.remove("visiting", "nochest");
  $("#visitBar")?.remove();
  renderNav();
  if (location.search) history.replaceState(history.state, "", location.pathname);
  redraw();
}

const ready = () => ui.view.ready();
/** Sails to a player's island (from the ranking or a link). */
export async function visitIsland(id) {
  if (ui.busy) return;
  let d;
  try {
    d = await api.island(id);
  } catch (error) {
    return void toast(esc(error.message), 5000);
  }
  if (ui.root) await travel(`Sailing to ${esc(d.n)}'s island`, () => enterVisit(d), ready);
}
const goHome = () => void travel("Back to your island", exitVisit, ready);

/** Puts the visited spots on the player's own island of that city. */
function copyVisit() {
  const { farm, small, c, lv } = ui.visit.d.islands[ui.visit.j];
  if (!confirm(`Put these spots on your own ${c} island? Your spots there are replaced.`)) return;
  void travel(
    "Back to your island",
    () => {
      exitVisit();
      S.city = c;
      P[c] = spots(c, structuredClone({ farm, small }));
      LV[c] = lv;
      TIMERS[c] = {};
      renderAll();
      toast("<b>Copied.</b> It is your island now, change anything.");
    },
    ready
  );
}

export function visitHTML() {
  if (inGuild()) return guildHTML();
  const { d, j } = ui.visit;
  if (S.sel) return visitSpot();
  const t = islandTotals(S.city);
  const others = d.islands.length > 1 ? `<div class="seg fill wr8">${d.islands.map((x, k) => `<button class="${k === j ? "on" : ""}" data-click="visitNext(${k})">${x.c}</button>`).join("")}</div>` : "";
  const hall = d.hall.length ? `<div class="pls">${link8("Battle trophies", d.hall.length, "openHall()")}</div>` : "";
  const rows = [...t.rows].sort((a, b) => b.v - a.v).map((r) => line8(r.img, r.name, "", r.empty ? "" : signed(r.v), `selectSpot('farm',${r.i})`));
  return `<div class="top8"><span class="city8">${esc(d.n)}</span><span class="lv8">${S.city}, level ${LV[S.city]}</span></div>${others}<div>${big(t.profit)}</div>${hall}<div class="lst">${rows.join("")}</div><button class="btn wide" data-click="copyVisit()">Copy this layout to my island</button>`;
}
function visitSpot() {
  const [kind, i] = S.sel;
  const p = P[S.city][kind][i];
  if (!p) return spotHead("Free spot", "Nothing planned here");
  const v = plotValue(S.city, kind, i);
  return spotHead(spotName(p), "") + (v == null ? "" : `<div>${big(v)}</div>`);
}

register({
  goHome,
  copyVisit,
  visitIsland: (id) => void visitIsland(id),
  visitNext(j) {
    showVisit(j);
    clearSel();
    redraw();
  }
});
