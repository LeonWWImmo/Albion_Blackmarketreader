// All islands at once: every character's islands on one sea, the harvest round between them, and
// travelling from one island to another.
import { CITIES, PSIZE, SEA_AT, SEEDS } from "../core/data.js";
import { islandTotals, timerOf } from "../core/calc.js";
import { big, dur, esc, mny, signed } from "../core/format.js";
import { P, S, blankCh, chOf, chars, is3dOn, openSpots, owned, pos, save, setCh, ui, withCh } from "../core/state.js";
import { register } from "./actions.js";
import { clearSel, renderAll, renderIns, switchCity } from "./app.js";
import { leaveCv } from "./chestView.js";
import { $, closeDr, closePop, layer, nap, secI } from "./kit.js";
import { buildMode, viewPop } from "./view.js";

// ---- characters

const COLORS = ["#7dd3ff", "#ffc35a", "#a3e06b", "#f78fb3", "#c9a7ff", "#ff9d6b"];
const colorOf = (id) => COLORS[Math.max(0, chars().findIndex((c) => c.id === id)) % COLORS.length];

function addCh() {
  const list = chars();
  const id = Math.max(...list.map((c) => c.id)) + 1;
  list.push({ id, n: `Character ${list.length + 1}`, d: blankCh() });
  S.seaCh = id;
  save();
  renderIns();
  if (innerWidth > 700) $("#chName")?.select();
}
function nameCh(id, name) {
  if (name.trim()) chOf(id).n = name.trim().slice(0, 24);
  save();
  renderIns(true);
}
function cutCh(id) {
  const c = chOf(id);
  if (chars().length < 2 || !confirm(`Remove ${c.n} and all islands planned for this character?`)) return;
  if (S.ch === id) setCh(chars().find((x) => x.id !== id).id);
  S.chars = chars().filter((x) => x.id !== id);
  S.seaCh = "all";
  S.round = null;
  renderAll();
}

// ---- what is on the sea

/** One row per planted island: profit, how many spots are ready, when the next one is. */
function seaRows(who = S.seaCh) {
  return chars()
    .filter((c) => who === "all" || who === c.id)
    .flatMap((c) =>
      withCh(c.id, () =>
        owned().map((city) => {
          const t = islandTotals(city);
          const left = t.rows.flatMap((r) => timerOf(r.kind, r.i, city)?.left ?? []);
          const growing = left.filter((x) => x > 0);
          return { ch: c.id, c: city, profit: t.profit, ready: left.length - growing.length, next: growing.length ? Math.min(...growing) : null, timers: left.length };
        })
      )
    );
}

/** The shortest way through these islands (at most seven, so every order can be tried). */
function shortest(stops) {
  const dist = (a, b) => Math.hypot(SEA_AT[a.c][0] - SEA_AT[b.c][0], SEA_AT[a.c][1] - SEA_AT[b.c][1]);
  let best = { way: stops, len: Infinity };
  const go = (way, rest, len) => {
    if (len >= best.len) return;
    if (!rest.length) best = { way, len };
    for (const s of rest) go([...way, s], rest.filter((x) => x !== s), len + (way.length ? dist(way.at(-1), s) : 0));
  };
  go([], stops, 0);
  return best.way;
}

/** The harvest round: islands with something ready, else those with timers, one character after the other. */
function roundOf(rows) {
  const use = [rows.filter((r) => r.ready), rows.filter((r) => r.timers), rows].find((l) => l.length) ?? [];
  return chars().flatMap((c) => shortest(use.filter((r) => r.ch === c.id)));
}

const stateText = (r) => (r.ready ? `${r.ready} ready` : r.next != null ? dur(r.next) : "No timers");

/** The spots of an island as little blocks for the sea map. */
const blocks = (city) =>
  P[city].farm.slice(0, openSpots(city)).flatMap((p, i) => {
    if (!p) return [];
    const [x, z] = pos(city, "farm", i);
    const field = p.type === "farm" || p.type === "herb";
    const color = field ? SEEDS.find((s) => s.k === p.k).color : p.type === "pasture" ? "#8fb765" : "#b3a98f";
    return [{ x, z, s: PSIZE.farm, t: p.type === "house" || p.type === "station" ? "house" : field ? "field" : "animals", l: p.t, c: color }];
  });

/** What the 3D view shows on the sea: signs, blocks and the round's route. */
export function seaData() {
  const rows = seaRows();
  const round = roundOf(rows);
  const colored = chars().length > 1 && S.seaCh === "all";
  const isl = {};
  for (const [c] of CITIES) {
    const here = rows.filter((r) => r.c === c).sort((a, b) => (b.ch === S.ch) - (a.ch === S.ch));
    if (!here.length) {
      isl[c] = { own: false, spots: [], html: `<b>${c}</b><span class="st">Nothing planned</span>` };
      continue;
    }
    const no = (r) => {
      const i = round.indexOf(r);
      return i < 0 ? "" : `<i class="no ${r.ready ? "rd" : ""}" style="background:${colored ? colorOf(r.ch) : "#fff"}">${i + 1}</i>`;
    };
    const [one] = here;
    const html =
      here.length === 1
        ? `<span class="l1">${no(one)}<b>${c}</b>${mny(one.profit)}</span><span class="st ${one.ready ? "rdy" : ""}">${stateText(one)}</span>`
        : `<b>${c}</b>${here.map((r) => `<button data-click="seaGo('${c}',${r.ch})">${no(r)}<span class="nm">${esc(chOf(r.ch).n)}</span>${mny(r.profit)}</button>`).join("")}`;
    isl[c] = { own: true, spots: withCh(one.ch, () => blocks(c)), html };
  }
  const routes = chars()
    .map((ch) => ({ col: colored ? colorOf(ch.id) : "#ffffff", stops: round.filter((r) => r.ch === ch.id).map((r) => r.c) }))
    .filter((r) => r.stops.length);
  return { isl, routes };
}

export function seaHTML() {
  const list = chars();
  const all = seaRows("all");
  const who = S.seaCh;
  const rows = who === "all" ? all : all.filter((r) => r.ch === who);
  const round = roundOf(rows);
  const many = list.length > 1;
  const mixed = many && who === "all";
  const sum = (l) => l.reduce((a, r) => a + r.profit, 0);
  const plural = (n, one) => `${n} ${one}${n === 1 ? "" : "s"}`;
  const head = `<div class="top8"><span class="city8">All islands</span><button class="tl8" data-click="closeSea()">Back to ${S.city}</button></div>`;
  const line = (r) => {
    const i = round.indexOf(r);
    return `<button class="ln se8" data-click="seaGo('${r.c}',${r.ch})"><i class="no ${i < 0 ? "off" : ""}"${i >= 0 && mixed ? ` style="background:${colorOf(r.ch)}"` : ""}>${i < 0 ? "" : i + 1}</i><span class="tx"><b>${r.c}</b><small class="${r.ready ? "wrn" : ""}">${mixed ? `${esc(chOf(r.ch).n)}, ` : ""}${stateText(r).toLowerCase()}</small></span>${signed(r.profit)}</button>`;
  };
  const islands = rows.length
    ? `<div>${big(sum(rows), plural(rows.length, "island") + (mixed ? `, ${plural(new Set(rows.map((r) => r.ch)).size, "character")}` : ""))}</div>${nextHTML(rows, round, many)}<div>${secI(round.length > 1 ? "Harvest round" : "Island", round.length > 1 ? "The shortest way between the cities, one character after the other. Islands with something ready come first." : "")}<div class="lst">${[...round, ...rows.filter((r) => !round.includes(r))].map(line).join("")}</div></div>`
    : `<div class="emp"><b>No islands yet</b><p>Click an island on the map to plan it${many ? ` for ${esc(chOf(who === "all" ? S.ch : who).n)}` : ""}.</p></div>`;
  const character = (c) => {
    const own = all.filter((r) => r.ch === c.id);
    const on = who === c.id;
    const edit = on
      ? `<div class="chn"><input class="inp" id="chName" maxlength="24" value="${esc(c.n)}" aria-label="Character name" data-change="nameCh(${c.id},this.value)" data-enter="">${many ? `<button class="tl8 rm" data-click="cutCh(${c.id})">Remove</button>` : ""}</div>`
      : "";
    return `<button class="ln ch8 ${on ? "me" : ""}" data-click="seaWho(${on && !many ? "'all'" : c.id})"><span class="tx"><b>${many ? `<i class="dt" style="background:${colorOf(c.id)}"></i>` : ""}${esc(c.n)}</b><small>${plural(own.length, "island")}</small></span>${own.length ? signed(sum(own)) : ""}</button>${edit}`;
  };
  const everyone = many ? `<button class="ln ch8 ${who === "all" ? "me" : ""}" data-click="seaWho('all')"><span class="tx"><b>All characters</b></span>${signed(sum(all))}</button>` : "";
  return `${head}${islands}<div>${secI("Characters")}<div class="lst">${everyone}${list.map(character).join("")}<button class="ln fr ch8" data-click="addCh()"><span class="tx"><b>Add a character</b></span><span class="ms">add</span></button></div></div>`;
}

function nextHTML(rows, round, many) {
  const ready = rows.filter((r) => r.ready);
  if (ready.length) {
    const n = ready.reduce((a, r) => a + r.ready, 0);
    return `<div class="nx go"><div><b>${n} ready on ${ready.length} island${ready.length > 1 ? "s" : ""}</b><small>${ready.length > 1 ? "Shortest round below" : round[0].c}</small></div><button class="btn primary" data-click="startRound()">Start</button></div>`;
  }
  const [next] = rows.filter((r) => r.next != null).sort((a, b) => a.next - b.next);
  return next ? `<div class="nx"><div><b>Next in ${dur(next.next)}</b><small>${next.c}${many ? `, ${esc(chOf(next.ch).n)}` : ""}</small></div></div>` : "";
}

// ---- travelling

function veil(html) {
  const el = layer("travel", "trv8");
  if (html == null) return el.classList.remove("in");
  el.innerHTML = `<b>${html}</b>`;
  void el.offsetWidth; // the fade starts from clear, also the first time
  el.classList.add("in");
}

/** Covers the island, lets `swap` change it (and wait for it), uncovers it again. One at a time. */
export async function travel(title, swap, ready = () => true) {
  if (ui.busy) return false;
  ui.busy = true;
  veil(title);
  await nap(460);
  try {
    await swap();
    for (let i = 0; i < 100 && is3dOn() && !ready(); i++) await nap(80);
  } catch (error) {
    console.warn("Islands:", error);
  }
  await nap(200);
  veil(null);
  ui.busy = false;
  return true;
}

export function leaveSea() {
  if (!S.sea) return;
  S.sea = false;
  ui.root.classList.remove("sea");
  ui.view?.seaOff();
}

/** Opens an island: from the sea map with a flight there. */
async function seaGo(city, who) {
  if (ui.busy) return;
  const here = S.sea ? seaRows().filter((r) => r.c === city) : [];
  const id = who ?? (here.find((r) => r.ch === S.ch) ?? here[0])?.ch ?? (S.seaCh === "all" ? S.ch : S.seaCh);
  if (S.sea && is3dOn()) {
    ui.view.seaFly(city);
    await nap(420);
  }
  await travel(city + (chars().length > 1 ? `<small>${esc(chOf(id).n)}</small>` : ""), () => {
    leaveSea();
    setCh(id);
    switchCity(city);
  }, () => ui.view.ready());
}
export function closeSea() {
  S.round = null;
  return seaGo(S.city, S.ch);
}

export async function openSea() {
  if (ui.visit || S.sea || ui.busy) return;
  leaveCv();
  closePop();
  closeDr();
  buildMode(false);
  viewPop(false);
  await travel("All islands", async () => {
    clearSel();
    S.seaCh = "all";
    S.sea = true;
    ui.root.classList.add("sea");
    renderIns();
    await ui.view?.sea(seaData());
  });
}

function startRound() {
  const stops = roundOf(seaRows()).filter((r) => r.ready).map((r) => ({ c: r.c, ch: r.ch }));
  if (!stops.length) return;
  S.round = { L: stops, i: 0 };
  void seaGo(stops[0].c, stops[0].ch);
}
function nextStop() {
  const r = S.round;
  if (++r.i < r.L.length) return void seaGo(r.L[r.i].c, r.L[r.i].ch);
  S.round = null;
  void openSea();
}

export const goIsland = (city, who) => void seaGo(city, who);
register({
  openSea: () => void openSea(),
  closeSea: () => void closeSea(),
  seaGo: goIsland,
  startRound,
  nextStop,
  addCh,
  nameCh,
  cutCh,
  seaWho(id) {
    S.seaCh = id;
    renderIns();
  }
});
