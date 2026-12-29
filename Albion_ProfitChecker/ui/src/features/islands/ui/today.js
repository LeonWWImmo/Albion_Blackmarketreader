// What to do on this island: what is ready now, the chests to open, what comes later. It follows the
// timers and the chests, so it ticks itself off as soon as the game (or the player) says it is done.
import { LIVE, SEEDS } from "../core/data.js";
import { islandTimers, rounds } from "../core/due.js";
import { focusGain } from "../core/calc.js";
import { dur, esc, fmtInt, icon } from "../core/format.js";
import { openRoute, placesOf } from "../core/places.js";
import { P, S, chOf, chars, fx, openSpots, save, ui } from "../core/state.js";
import { q, register } from "./actions.js";
import { clearSel, renderIns, update } from "./app.js";
import { inf, secI, spotHead } from "./kit.js";
import { readerSays } from "./live.js";

export function openBoard() {
  clearSel();
  S.board = true;
  update();
}

const plural = (n, one) => `${n} ${one}${n === 1 ? "" : "s"}`;
const HOUR = 3600e3;

// ---- the player's own ticks: only for what no timer knows

const today = () => new Date().toISOString().slice(0, 10);
/** Every character's islands have their own ticks. */
const tickKey = (k) => `${S.ch}|${S.city}|${k}`;
const isDone = (k) => S.daily?.day === today() && !!S.daily.done[tickKey(k)];
function tickTask(k) {
  const done = isDone(k);
  if (S.daily?.day !== today()) S.daily = { day: today(), done: {} };
  S.daily.done[tickKey(k)] = !done;
  ui.view?.sync();
  save();
  renderIns();
}

// ---- the list

const VERB = { farm: "Harvest and replant", herb: "Harvest and replant", pasture: "Collect from", kennel: "Collect", house: "Hand in journals:" };
const spotOf = (key) => P[S.city].farm[+key.replace(/\D/g, "")];
const imgOf = (p) => (p.type === "kennel" ? p.id : (LIVE.find((x) => x.k === p.k)?.id ?? SEEDS.find((x) => x.k === p.k)?.id));
const named = (g) => `${g.name}${g.keys.length > 1 ? ` <i>×${g.keys.length}</i>` : ""}`;
const hour = (at, now) => {
  const d = new Date(at);
  const time = d.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });
  return at - now < 12 * HOUR || d.toDateString() === new Date(now).toDateString() ? time : `${d.toLocaleDateString("en-GB", { weekday: "short" })} ${time}`;
};

/** Everything on this island: { now, later, done }, each [{ k, t, s, img?, icon?, go? }]; go: what a click does. */
export function tasks(now = Date.now()) {
  const out = { now: [], later: [], done: [] };
  const spots = islandTimers().find((x) => x.ch === S.ch && x.city === S.city)?.spots ?? [];
  const { ready, idle } = rounds(spots, now);
  const start = (g) => `startSpots(${+S.ch},${q(S.city)},'${g.keys.join()}')`;
  for (const g of ready) out.now.push({ k: `r${g.keys[0]}`, t: `${VERB[spotOf(g.keys[0])?.type] ?? "Harvest"} ${named(g)}`, s: `Ready since ${dur(Math.max(60_000, now - g.at))}`, img: g.img, go: start(g) });

  const planted = P[S.city].farm.slice(0, openSpots(S.city)).filter((p) => p && p.type !== "station" && p.type !== "house");
  const animals = planted.filter((p) => p.type === "pasture" || p.type === "kennel");
  const wet = planted.filter(fx);
  const own = [
    animals.length && { k: "feed", t: `Feed ${plural(animals.length, "animal spot")}`, s: "Hungry animals stop growing", img: imgOf(animals[0]) },
    wet.length && { k: "focus", t: `Water and nurture ${plural(wet.length, "spot")}`, s: `${fmtInt(wet.reduce((n, p) => n + focusGain(p).on.f, 0))} focus a day`, img: imgOf(wet[0]) }
  ].filter(Boolean);
  for (const x of own) out[isDone(x.k) ? "done" : "now"].push({ ...x, go: `tickTask('${x.k}')` });

  const route = openRoute(placesOf(S.city), S.city);
  const chests = route.flatMap((x) => x.chests);
  if (chests.length) {
    const fresh = chests.filter((c) => c.state === "new").length;
    const s = [fresh && `${fresh} never opened`, chests.length > fresh && `${chests.length - fresh} not opened for 5 days`].filter(Boolean).join(", ");
    out.now.push({ k: "chests", t: `Open ${plural(chests.length, "chest")}`, s, icon: "inventory_2", go: "cvMissing()", way: true });
  }
  for (const g of idle) out.now.push({ k: `i${g.keys[0]}`, t: `Plant or start ${named(g)}`, s: "No timer is running", img: g.img, go: start(g) });

  // what was started today is done for today, the rest runs since yesterday
  const midnight = new Date(now).setHours(0, 0, 0, 0);
  const run = spots.filter((x) => x.at > now);
  const begun = (x) => x.at - x.h * HOUR >= midnight;
  for (const g of rounds(run.filter((x) => !begun(x)), now).running) out.later.push({ k: `l${g.keys[0]}`, t: named(g), s: `in ${dur(g.at - now)}`, at: hour(g.at, now), img: g.img });
  for (const g of rounds(run.filter(begun), now).running) out.done.push({ k: `d${g.keys[0]}`, t: named(g), s: `Ready again ${hour(g.at, now)}`, img: g.img });
  return out;
}
/** How many things wait on this island, for its sign. */
export const tasksLeft = () => (ui.visit ? 0 : tasks().now.length);

const pic = (x) => (x.img ? `<img src="${icon(x.img, 64)}" alt="">` : `<span class="ic9"><span class="ms">${x.icon}</span></span>`);
const taskLine = (x, on) =>
  `<div class="tsk9 ${on ? "on" : ""}">${x.way ? '<span class="ms go9">arrow_forward</span>' : `<button class="ck9" ${x.go ? `data-click="${x.go}"` : "disabled"} aria-pressed="${on}" aria-label="${on ? "Done" : "Mark as done"}"><span class="ms">check</span></button>`}${pic(x)}<button class="tx" ${x.go ? `data-click="${x.go}"` : "disabled"}><b>${x.t}</b><small>${x.s}</small></button>${x.at ? `<em>${x.at}</em>` : ""}</div>`;

/** The player's other islands: where something waits, the soonest first. */
function elsewhere(now) {
  const rows = islandTimers()
    .filter((x) => x.ch !== S.ch || x.city !== S.city)
    .map((x) => ({ ...x, ready: x.spots.filter((s) => s.at && s.at <= now).length, next: Math.min(...x.spots.map((s) => (s.at > now ? s.at : Infinity))) }))
    .filter((x) => x.ready || x.next < Infinity)
    .sort((a, b) => b.ready - a.ready || a.next - b.next);
  if (!rows.length) return "";
  const line = (x) => `<button class="ln np9" data-click="seaGo(${q(x.city)},${+x.ch})"><span class="tx"><b>${x.city}${chars().length > 1 ? `, ${esc(chOf(x.ch).n)}` : ""}</b><small class="${x.ready ? "wrn" : ""}">${x.ready ? `${x.ready} ready` : `Next in ${dur(x.next - now)}`}</small></span><span class="ms">chevron_right</span></button>`;
  return `<div>${secI("Your other islands")}<div class="lst">${rows.map(line).join("")}</div></div>`;
}

export function boardHTML() {
  const now = Date.now();
  const list = tasks(now);
  const all = list.now.length + list.done.length;
  const { on } = readerSays();
  const how = on ? "The game is connected: this list ticks itself." : '<button class="tl8" data-click="openReader()">Connect the game and it ticks itself</button>';
  const part = (title, rows, done, tip) => (rows.length ? `<div>${secI(title, tip)}<div class="tdl9">${rows.map((x) => taskLine(x, done)).join("")}</div></div>` : "");
  if (!all && !list.later.length) return `${spotHead("To do", `${S.city} island`)}<div class="emp"><b>Nothing to do yet</b><p>Put fields, animals or laborers on your island, then their work shows up here.</p></div>${elsewhere(now)}`;
  const head = list.now.length ? `<b>${list.now.length}</b><span>to do now</span>` : `<b>All done</b><span>${list.later.length || list.done.length ? "until the next one is ready" : ""}</span>`;
  return `${spotHead("To do", `${S.city} island`)}<div class="big8">${head}</div>${all ? `<div class="foc"><div><span>Today</span><span>${list.done.length} of ${all} done</span></div><i><em style="width:${(list.done.length / all) * 100}%"></em></i></div>` : ""}
  ${part("Now", list.now, false)}${part("Later", list.later, true, "Runs since yesterday or longer.").replaceAll('tsk9 on"', 'tsk9 lt"')}${part("Done today", list.done, true)}${elsewhere(now)}<div class="sub8">${how} ${on ? inf("Harvesting, planting, journals and chests are seen by our program. Feeding and watering you tick yourself.") : ""}</div>`;
}

register({ openBoard, tickTask });
