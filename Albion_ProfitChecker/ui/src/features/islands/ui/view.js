// How the island is shown: tabs, the three views of the map, light, weather, colours by profit.
import { focusGain, plotValue, storedIn } from "../core/calc.js";
import { fmt } from "../core/format.js";
import { priceVersion } from "../core/market.js";
import { LV, P, S, inGuild, openSpots, save, ui } from "../core/state.js";
import { register } from "./actions.js";
import { clearSel, renderIns, setTab } from "./app.js";
import { closeCv, openCv } from "./chestView.js";
import { fillChestPrices } from "./chests.js";
import { $, $$, layer, secI, swRow } from "./kit.js";
import { tabsOf } from "./shell.js";

// ---- tabs

let shownFor = null;
export function renderNav() {
  const nav = $("#tabs9");
  const kind = inGuild();
  if (nav && (nav !== shownFor?.nav || kind !== shownFor.kind)) {
    if (shownFor?.nav === nav || kind) nav.innerHTML = tabsOf(kind);
    shownFor = { nav, kind };
  }
  for (const b of $$("#tabs9 button")) {
    const on = b.dataset.v === S.tab;
    b.classList.toggle("on", on);
    on ? b.setAttribute("aria-current", "page") : b.removeAttribute("aria-current");
  }
  renderMapView();
}
function openTab(tab) {
  setTab(tab);
  renderNav();
}

// ---- the map: normal, chests, or the silver stored in every building

const mapView = () => (S.cv ? "chests" : S.heat === "stored" ? "silver" : "normal");
function renderMapView() {
  const now = mapView();
  for (const b of $$("#mapView button")) {
    const on = b.dataset.v === now;
    b.classList.toggle("on", on);
    b.setAttribute("aria-pressed", on);
  }
}
function setMapView(view) {
  viewPop(false);
  if (view === mapView()) return;
  if (view === "chests") return openCv();
  closeCv();
  clearSel();
  setHeat(view === "silver" ? "stored" : "");
  if (view === "silver") void fillChestPrices();
  renderIns();
}

// ---- colouring the spots by what they earn

/** Red over yellow to green, for t from 0 to 1. */
function heatCol(t) {
  const [red, yellow, green] = [
    [248, 113, 113],
    [251, 191, 36],
    [74, 222, 128]
  ];
  const mix = (a, b, k) => a.map((v, i) => Math.round(v + (b[i] - v) * k));
  const [r, g, b] = t < 0.5 ? mix(red, yellow, t * 2) : mix(yellow, green, t * 2 - 1);
  return { col: `rgb(${r},${g},${b})`, hex: (r << 16) | (g << 8) | b };
}

let heat = { key: "", values: [] };
/** What each farm spot earns (or earns per focus); undefined = nothing there, null = does not count. */
function heatValues(mode) {
  const key = JSON.stringify([S.city, LV[S.city], P[S.city].farm, S.premium, S.water, S.sellMode, S.specs, mode, priceVersion]);
  if (heat.key !== key) {
    const value = (p, i) => {
      if (!p) return undefined;
      if (mode !== "focus") return plotValue(S.city, "farm", i);
      const g = p.type === "house" || p.type === "station" ? null : focusGain(p);
      return g?.on.f > 0 ? g.per : null;
    };
    heat = { key, values: P[S.city].farm.slice(0, openSpots(S.city)).map(value) };
  }
  return heat.values;
}

/** What lies in each house, undefined on the other spots. */
function storedValues() {
  const by = new Map(storedIn(S.city).map((x) => [x.key, x.v]));
  return P[S.city].farm.map((_, i) => by.get(`farm${i}`));
}

/** Colour and text of a spot in the 3D view while the spots are coloured. */
export function heatOf(kind, i, mode) {
  const stored = mode === "stored";
  const values = stored ? storedValues() : heatValues(mode);
  const v = kind === "farm" ? values[i] : undefined;
  if (v === undefined) return null;
  if (stored && !v) return { t: null, txt: "empty", col: "#9aa4af", hex: 0x9aa4af };
  if (v === null) return { t: null, txt: mode === "focus" ? "no focus" : "–", col: "#9aa4af", hex: 0x9aa4af };
  const all = values.filter((x) => (stored ? x > 0 : x != null));
  const below = all.filter((x) => x < v).length;
  const same = all.filter((x) => x === v).length;
  const t = all.length > 1 ? (below + (same - 1) / 2) / (all.length - 1) : 1;
  return { t, txt: mode === "focus" ? `${fmt(v)}/focus` : fmt(v, !stored), ...heatCol(t) };
}

export function setHeat(mode) {
  S.heat = mode || null;
  save();
  ui.view?.setHeat(S.heat);
  renderHeat();
}

/** The legend of the colours. */
export function renderHeat() {
  if (!S.heat || S.heat === "stored") return void $("#heatBox")?.classList.remove("show");
  const el = layer("heatBox", "float heat8", $("#view-island"));
  el.innerHTML = `<span>${S.heat === "day" ? "Silver a day" : "Silver per focus"}</span><span class="dim">least</span><i></i><span class="dim">most</span><button class="ib" data-click="setHeat('')" title="Turn off"><span class="ms">close</span></button>`;
  el.classList.add("show");
}

// ---- weather in the 3D view

/** What falls from the sky: a new one every four hours unless the player picked one. Snow by itself only in Fort Sterling: it takes the green from the others. */
export function weatherState() {
  if (S.wx) return S.wx;
  const now = Date.now();
  const r = (((Math.floor(now / (4 * 3600e3)) * 2654435761) >>> 0) % 1000) / 1000;
  return r < 0.55 ? "clear" : r < 0.78 ? "cloudy" : S.city === "Fort Sterling" ? "snow" : "rain";
}

// ---- the map settings

export function viewPop(on) {
  const p = $("#view8");
  const show = on ?? !p.classList.contains("show");
  if (show === p.classList.contains("show")) return;
  p.classList.toggle("show", show);
  $("#bView").classList.toggle("on", show);
  if (show) renderView();
}

function renderView() {
  const p = $("#view8");
  if (!p?.classList.contains("show")) return;
  const seg = (list, cur, action) => `<div class="seg fill">${list.map(([v, label]) => `<button class="${cur === v ? "on" : ""}" data-click="${action}(${typeof v === "string" ? `'${v}'` : v})">${label}</button>`).join("")}</div>`;
  p.innerHTML = `<div>${secI("Light")}${seg([[0, "Now"], [1, "Day"], [2, "Sunset"], [3, "Night"]], ui.view?.timeMode ?? 0, "setLight")}</div>
    <div>${secI("Weather")}${seg([["", "Auto"], ["clear", "Clear"], ["rain", "Rain"], ["snow", "Snow"]], S.wx || "", "setWeather")}</div>
    ${S.cv ? "" : `${inGuild() ? "" : `<div>${secI("Colour the spots by")}${seg([["", "None"], ["day", "Profit"], ["focus", "Focus"]], S.heat === "stored" ? "" : S.heat || "", "pickHeat")}</div>`}${swRow(S.signs !== false, "Show what you can click", "Names, outlines and free spots", "setSigns()")}`}
    <div class="vw9"><button class="btn" data-click="fitIsland()">Whole island</button><button class="ib" data-click="zoom(1.35)" title="Zoom out"><span class="ms">remove</span></button><button class="ib" data-click="zoom(0.74)" title="Zoom in"><span class="ms">add</span></button></div>${ui.visit || S.cv ? "" : '<button class="tl8 rm" id="bClear" data-click="askClear(this)" data-pop>Clear this island</button>'}`;
}

register({
  openTab,
  setMapView,
  setHeat,
  viewPop,
  pickHeat(mode) {
    setHeat(mode);
    renderIns();
    renderView();
  },
  setLight(mode) {
    ui.view?.setTime(mode);
    renderView();
  },
  setWeather(w) {
    S.wx = w || null;
    save();
    ui.view?.wake();
    renderView();
  },
  setSigns() {
    S.signs = S.signs === false;
    save();
    renderView();
    if (S.signs) ui.view?.wave();
  }
});
