// Changing what stands on the island: planting, houses, focus, timers, filling free spots.
import { LAB, STATIONS } from "../core/data.js";
import { OPT, bestOf, focusGain, houseCalc, plotValue, spotName, timerOf } from "../core/calc.js";
import { fmt } from "../core/format.js";
import { P, S, TIMERS, clearTimer, is3dOn, openSpots, ui } from "../core/state.js";
import { clearSel, selectSpot, update } from "./app.js";
import { parseAction, register, runAction } from "./actions.js";
import { closePop, later, pop8, toast } from "./kit.js";

export const FOCUS_A_DAY = 10000;
const farm = () => P[S.city].farm;
/** Laborers worth a house, by what they bring in a house of this tier. */
export const laborers = (t) => LAB.filter((l) => l.kind !== "fish").map((l) => ({ k: l.k, name: l.name, v: houseCalc({ type: "house", t, lab: l.k }).day }));

function plant(i, type) {
  if (type === "house") return build(i, 6);
  clearTimer("farm", i);
  const { k } = bestOf(OPT[type]());
  farm()[i] = type === "kennel" ? { type, id: k } : type === "pasture" ? { type, k, mode: "best" } : { type, k };
}

function build(i, t) {
  clearTimer("farm", i);
  const old = farm()[i];
  farm()[i] = { type: "house", t, lab: old?.type === "house" ? old.lab : bestOf(laborers(t)).k };
}

export function setType(i, type) {
  plant(i, type);
  update();
}
export function setK(i, k) {
  farm()[i].k = k;
  clearTimer("farm", i);
  update();
}
export function setPet(i, id) {
  farm()[i].id = id;
  clearTimer("farm", i);
  update();
}
export function setMode(i, mode) {
  farm()[i].mode = mode;
  update();
}
export function setTier(i, t) {
  build(i, t);
  update();
}
export function setLab(i, lab) {
  const p = farm()[i];
  if (!p.lab !== !lab) clearTimer("farm", i);
  p.lab = lab || null;
  update();
}
export function emptyHouse(i) {
  clearTimer("farm", i);
  farm()[i] = { type: "house", t: 6, lab: null };
  update();
}
export function setStation(i, k, t) {
  const d = STATIONS.find((x) => x.k === k);
  P[S.city].small[i] = { type: "station", k, t: d.fixed ? 3 : Math.max(d.min || 2, t || 6) };
  update();
}
export function removeSpot(kind, i) {
  P[S.city][kind][i] = null;
  clearTimer(kind, i);
  update();
}

/** Asks before the island on screen is emptied. */
function askClear(btn) {
  const { farm, small } = P[S.city];
  const n = [...farm, ...small].filter(Boolean).length;
  if (!n) return toast("This island is empty already");
  pop8(
    btn,
    `<div class="clr8"><b>Clear ${S.city}?</b><p>${n === 1 ? "1 spot is" : `${n} spots are`} emptied and the timers stop. Your chests and other islands stay.</p><div><button class="btn" data-click="closePop()">Cancel</button><button class="btn red8" data-click="clearIsland()">Clear island</button></div></div>`,
    290
  );
}
export function clearIsland() {
  if (ui.visit) return;
  for (const spots of Object.values(P[S.city])) spots.fill(null);
  delete TIMERS[S.city];
  closePop();
  clearSel();
  update();
  toast(`${S.city} is empty`);
}

/** Fills every free spot: the four best fields, then houses with the laborers that earn most. */
export function autoFill() {
  const fields = ["farm", "herb", "pasture"].flatMap((type) => OPT[type]().map((o) => ({ type, ...o }))).sort((a, b) => b.v - a.v);
  const labs = laborers(6)
    .filter((l) => l.v > 0)
    .sort((a, b) => b.v - a.v)
    .slice(0, 4);
  let planted = 0;
  let houses = 0;
  farm().forEach((p, i) => {
    if (p || i >= openSpots(S.city)) return;
    if (planted >= 4 && labs.length) {
      farm()[i] = { type: "house", t: 6, lab: labs[houses++ % labs.length].k };
      return;
    }
    const { type, k } = fields[planted++ % fields.length];
    farm()[i] = type === "pasture" ? { type, k, mode: "best" } : { type, k };
  });
  S.sel = null;
  S.merchant = false;
  update();
}

// ---- focus

export function setFocus(i, on) {
  farm()[i].focus = on;
  update();
}
/** Gives the day's focus to the spots that earn most from it. */
export function focusBest() {
  let left = S.premium ? FOCUS_A_DAY : 0;
  farm()
    .slice(0, openSpots(S.city))
    .filter((p) => p && p.type !== "house" && p.type !== "station")
    .map((p) => ({ p, g: focusGain(p) }))
    .sort((a, b) => b.g.per - a.g.per)
    .forEach(({ p, g }) => {
      p.focus = g.per > 0 && g.on.f <= left;
      if (p.focus) left -= g.on.f;
    });
  update();
}

// ---- timers

const start = (kind, i) => ((TIMERS[S.city] ??= {})[kind + i] = Date.now());

/** Coins fly from a harvested spot to the bank. */
function harvested(kind, i) {
  if (ui.visit || !is3dOn()) return;
  const v = Math.max(0, plotValue(S.city, kind, i) || 0);
  ui.view.coins(kind, i, v > 0 ? fmt(v, true) : null);
}

export function startTimer(kind, i) {
  if (ui.visit) return;
  const t = timerOf(kind, i);
  if (t && t.left <= 0) harvested(kind, i);
  start(kind, i);
  update();
}

export function startAll(onlyReady) {
  if (ui.visit) return;
  let n = 0;
  farm()
    .slice(0, openSpots(S.city))
    .forEach((p, i) => {
      if (!p) return;
      const t = timerOf("farm", i);
      const ready = t && t.left <= 0;
      if (ready) later(() => harvested("farm", i), ++n * 160);
      if (!onlyReady || !t || ready) start("farm", i);
    });
  update();
}
export const harvestAll = () => startAll(true);

/** Selects the next of these spots ("0,4,7") with every click. */
export function cycleSpot(list) {
  const at = list.split(",");
  if (!at[0]) return;
  cycleSpot.n = cycleSpot.k === list ? (cycleSpot.n + 1) % at.length : 0;
  cycleSpot.k = list;
  selectSpot("farm", +at[cycleSpot.n]);
}

// ---- preview: hovering a choice shows on the island what it would earn

const PREVIEW = new Set(["setK", "setPet", "setType", "setTier", "setLab", "setMode"]);
export function ghostTry(btn) {
  const code = btn.getAttribute("data-click");
  if (!code || !S.sel || S.sel[0] !== "farm" || !is3dOn() || ui.visit || ui.view.room() || btn.classList.contains("on")) return;
  if (!parseAction(code, btn).every(([name]) => PREVIEW.has(name))) return;
  const i = S.sel[1];
  const c = S.city;
  const before = plotValue(c, "farm", i) ?? 0;
  const spot = structuredClone(P[c].farm[i]);
  const timer = { ...TIMERS[c] };
  ui.trial = true;
  try {
    runAction(code, btn);
    if (JSON.stringify(P[c].farm[i]) === JSON.stringify(spot)) return;
    const d = (plotValue(c, "farm", i) ?? 0) - before;
    ui.view.ghost("farm", i, `<b class="${d < 0 ? "neg" : "pos"}">${fmt(d, true)}</b><small>a day · ${spotName(P[c].farm[i])}</small>`, d >= 0);
  } finally {
    ui.trial = false;
    P[c].farm[i] = spot;
    TIMERS[c] = timer;
  }
}

// ---- build mode: dragging a building onto a spot

/** What can be dragged onto the island: type, name, picture. */
export const DOCK = [
  ["farm", "Crops", "T1_FARM_CARROT_SEED"],
  ["herb", "Herbs", "T2_FARM_AGARIC_SEED"],
  ["pasture", "Animals", "T3_FARM_CHICKEN_BABY"],
  ["kennel", "Mounts", "T6_FARM_DIREWOLF_BABY"],
  ["house", "House", "T6_FURNITUREITEM_BED"]
];

/** Follows the pointer from the dock until it lets go over a spot. */
export function startDrag(e, el) {
  e.preventDefault();
  const type = el.dataset.k;
  const label = document.createElement("div");
  label.className = "ghost";
  label.textContent = el.textContent.trim();
  ui.root.appendChild(label);
  S.drag = type;
  ui.root.classList.add("dropping");
  ui.view?.sync();
  const end = new AbortController();
  const move = (ev) => {
    label.style.left = `${ev.clientX}px`;
    label.style.top = `${ev.clientY}px`;
  };
  const drop = (ev) => {
    end.abort();
    label.remove();
    S.drag = null;
    ui.root?.classList.remove("dropping");
    const hit = ev.type === "pointerup" && is3dOn() ? ui.view.pick(ev.clientX, ev.clientY) : null;
    if (hit?.kind === "farm" && hit.i < openSpots(S.city)) {
      plant(hit.i, type);
      selectSpot("farm", hit.i);
    } else ui.view?.sync();
  };
  move(e);
  addEventListener("pointermove", move, { signal: end.signal });
  addEventListener("pointerup", drop, { signal: end.signal });
  addEventListener("pointercancel", drop, { signal: end.signal });
}

register({ setType, setK, setPet, setMode, setTier, setLab, emptyHouse, setStation, removeSpot, askClear, clearIsland, autoFill, setFocus, focusBest, startTimer, startAll, harvestAll, cycleSpot });
