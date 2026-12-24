// How the island is shown: tabs, light, weather, colours by profit, looking ahead, build mode.
import { focusGain, plotValue, timerOf } from "../core/calc.js";
import { fmt, icon } from "../core/format.js";
import { priceVersion } from "../core/market.js";
import { LV, P, S, openSpots, save, simNow, ui } from "../core/state.js";
import { register } from "./actions.js";
import { deselect, renderIns, setTab } from "./app.js";
import { $, $$, later, layer, secI, swRow } from "./kit.js";
import { DOCK } from "./spots.js";

// ---- tabs

const VIEWS = {
  profits: [
    ["crops", "Plants"],
    ["animals", "Animals"],
    ["mounts", "Mounts"],
    ["laborers", "Journals"]
  ],
  prices: [
    ["prices", "Market"],
    ["costs", "Buildings"]
  ]
};
const groupOf = (tab) => Object.keys(VIEWS).find((g) => VIEWS[g].some(([v]) => v === tab)) ?? "island";
/** The tab last open in each group. */
const last = {};

/** Opens a group of tabs (at the tab last seen there) or one of its tabs. */
export function nav8(group, tab) {
  setTab(group === "island" ? "island" : (last[group] = tab ?? last[group] ?? VIEWS[group][0][0]));
  renderNav();
}

let drawnNav = "";
export function renderNav() {
  if (drawnNav === S.tab && $("#nav8 .on")) return;
  drawnNav = S.tab;
  const group = groupOf(S.tab);
  for (const b of $$("#nav8 button")) b.classList.toggle("on", b.dataset.g === group);
  const sub = $("#sub8");
  sub.hidden = group === "island";
  sub.innerHTML = (VIEWS[group] ?? []).map(([v, label]) => `<button class="${v === S.tab ? "on" : ""}" data-click="nav8('${group}','${v}')">${label}</button>`).join("");
}

// ---- looking ahead

const DAY_MS = 864e5;
function lapseWhen() {
  const d = new Date(simNow());
  const day = d.toDateString() === new Date().toDateString() ? "Today" : d.toDateString() === new Date(Date.now() + DAY_MS).toDateString() ? "Tomorrow" : d.toLocaleDateString("en-GB", { weekday: "long" });
  return `${day} ${d.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" })}`;
}

export function setLapse(hours) {
  ui.lapse = Math.max(0, Math.min(48, +hours || 0));
  ui.view?.setSim(ui.lapse);
  ui.view?.sync();
  lapseRead();
  clearTimeout(setLapse.t);
  setLapse.t = later(renderIns, 180);
}

function lapseRead() {
  const el = $("#lpRead");
  if (!el) return;
  const timers = P[S.city].farm.map((_, i) => timerOf("farm", i)).filter(Boolean);
  const ready = timers.filter((t) => t.left <= 0).length;
  el.textContent = (ui.lapse ? lapseWhen() : "Now") + (timers.length ? ` · ${ready} of ${timers.length} ready` : "");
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

/** Colour and text of a spot in the 3D view while the spots are coloured. */
export function heatOf(kind, i, mode) {
  const values = heatValues(mode);
  const v = kind === "farm" ? values[i] : undefined;
  if (v === undefined) return null;
  if (v === null) return { t: null, txt: mode === "focus" ? "no focus" : "–", col: "#9aa4af", hex: 0x9aa4af };
  const all = values.filter((x) => x != null);
  const below = all.filter((x) => x < v).length;
  const same = all.filter((x) => x === v).length;
  const t = all.length > 1 ? (below + (same - 1) / 2) / (all.length - 1) : 1;
  return { t, txt: mode === "focus" ? `${fmt(v)}/focus` : fmt(v, true), ...heatCol(t) };
}

export function setHeat(mode) {
  S.heat = mode || null;
  save();
  ui.view?.setHeat(S.heat);
  renderHeat();
}

/** The legend of the colours. */
export function renderHeat() {
  if (!S.heat) return void $("#heatBox")?.classList.remove("show");
  const el = layer("heatBox", "float heat8", $("#view-island"));
  el.innerHTML = `<span>${S.heat === "day" ? "Silver a day" : "Silver per focus"}</span><span class="dim">least</span><i></i><span class="dim">most</span><button class="ib" data-click="setHeat('')" title="Turn off"><span class="ms">close</span></button>`;
  el.classList.add("show");
}

// ---- weather in the 3D view

/** What falls from the sky: a new one every four hours unless the player picked one. Snow by itself only in Fort Sterling: it takes the green from the others. */
export function weatherState() {
  if (S.wx) return S.wx;
  const now = simNow();
  const r = (((Math.floor(now / (4 * 3600e3)) * 2654435761) >>> 0) % 1000) / 1000;
  return r < 0.55 ? "clear" : r < 0.78 ? "cloudy" : S.city === "Fort Sterling" ? "snow" : "rain";
}

// ---- the View menu

export function viewPop(on) {
  const p = $("#view8");
  const show = on ?? !p.classList.contains("show");
  if (show === p.classList.contains("show")) return;
  p.classList.toggle("show", show);
  $("#bView").classList.toggle("on", show);
  if (show) renderView();
  else if (ui.lapse) setLapse(0);
}

function renderView() {
  const p = $("#view8");
  if (!p?.classList.contains("show")) return;
  const seg = (list, cur, action) => `<div class="seg fill">${list.map(([v, label]) => `<button class="${cur === v ? "on" : ""}" data-click="${action}(${typeof v === "string" ? `'${v}'` : v})">${label}</button>`).join("")}</div>`;
  p.innerHTML = `<div>${secI("Light")}${seg([[0, "Now"], [1, "Day"], [2, "Sunset"], [3, "Night"]], ui.view?.timeMode ?? 0, "setLight")}</div>
    <div>${secI("Weather")}${seg([["", "Auto"], ["clear", "Clear"], ["rain", "Rain"], ["snow", "Snow"]], S.wx || "", "setWeather")}</div>
    <div>${secI("Colour the spots by")}${seg([["", "None"], ["day", "Silver"], ["focus", "Focus"]], S.heat || "", "pickHeat")}</div>
    <div><div class="sec"><span>Look ahead</span><span id="lpRead"></span></div><input type="range" id="lpR" aria-label="Hours ahead" min="0" max="48" step=".5" value="${ui.lapse}" data-input="setLapse(this.value)"></div>${swRow(S.signs !== false, "Show what you can click", "Names, outlines and free spots", "setSigns()")}`;
  lapseRead();
}

// ---- build mode

export function buildMode(on = !S.build8) {
  S.build8 = on;
  ui.root.classList.toggle("building", on);
  $("#bBuild").classList.toggle("on", on);
  if (!on) return;
  const things = DOCK.map(([k, label, img]) => `<button class="dk" data-k="${k}"><img src="${icon(img, 64)}" alt="" draggable="false"><span>${label}</span></button>`);
  $("#dock").innerHTML = `${things.join("")}<i class="dk-sep"></i><button class="btn" data-click="autoFill()">Fill best</button><button class="btn primary" data-click="buildMode()">Done</button>`;
  deselect();
  ui.view?.fit();
}

register({
  nav8,
  setLapse,
  setHeat,
  viewPop,
  buildMode,
  pickHeat(mode) {
    setHeat(mode);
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
