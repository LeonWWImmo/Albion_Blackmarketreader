// The day's work: the shopping list, tasks to tick, reminders and price alerts.
import { LAB, LIVE, PETS, SEEDS } from "../core/data.js";
import { backLo, crop, focusGain, houseCalc, islandTotals, livestock, pet, timerOf } from "../core/calc.js";
import { fmt, fmtInt, icon, nm } from "../core/format.js";
import { buyP, sellP } from "../core/market.js";
import { P, S, fx, openSpots, save, ui } from "../core/state.js";
import { register } from "./actions.js";
import { clearSel, renderIns, update } from "./app.js";
import { openItem } from "./details.js";
import { $, blk, later, more, openDr, secI, spotHead, swRow, toast } from "./kit.js";

export function openBoard() {
  clearSel();
  S.board = true;
  update();
}

export const boardHTML = () => {
  const tasks = todayTasks();
  const list = tasks.map((x) => `<button class="${isDone(x.k) ? "on" : ""}" data-click="tickTask('${x.k}')"><span class="ms">check</span><span>${x.t}<small>${x.s}</small></span></button>`).join("");
  return `${spotHead("Shopping list", `${S.city} island`)}${shopHTML()}${tasks.length ? `<div>${secI("Today", "Tick what you did. The list starts fresh every day.")}<div class="tk8">${list}</div></div>` : ""}`;
};

// ---- today's tasks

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

/** The planted spots of the island shown. */
const planted = () => P[S.city].farm.slice(0, openSpots(S.city)).flatMap((p, i) => (p && p.type !== "station" ? [{ p, i }] : []));
const plural = (n, one) => `${n} ${one}${n === 1 ? "" : "s"}`;

export function todayTasks() {
  const n = { harvest: 0, focus: 0, feed: 0, prod: 0, journals: 0 };
  let focus = 0;
  for (const { p, i } of planted()) {
    if (p.type === "house") {
      n.journals += houseCalc(p).n;
      continue;
    }
    const grows = p.type === "farm" || p.type === "herb";
    const gives = p.type === "pasture" && livestock(LIVE.find((x) => x.k === p.k), p.mode, fx(p)).mode === "prod";
    const t = timerOf("farm", i);
    if (grows && (!t || t.left <= 0)) n.harvest++;
    if (!grows) n.feed++;
    if (gives) n.prod++;
    else if (fx(p)) {
      n.focus++;
      focus += focusGain(p).on.f;
    }
  }
  return [
    { k: "harvest", t: `Harvest and replant ${plural(n.harvest, "farm")}`, s: "Then start the timers" },
    { k: "focus", t: `Water and nurture ${plural(n.focus, "spot")}`, s: `${fmtInt(focus)} focus a day` },
    { k: "feed", t: `Feed ${plural(n.feed, "animal spot")}`, s: "Hungry animals stop growing" },
    { k: "prod", t: "Collect eggs and milk", s: plural(n.prod, "pasture") },
    { k: "journals", t: `Hand in ${plural(n.journals, "full journal")}`, s: "Take what the laborers brought back" }
  ].filter((x) => n[x.k]);
}

// ---- shopping list

/** What the next round (or week) needs: seeds, babies, food, journals, minus what comes back and what is there. */
function shopNeeds() {
  const week = S.shopH === "week";
  const list = new Map();
  const own = {};
  const add = (id, kind, need, back = 0, sure = back) => {
    const r = list.get(id) ?? { id, kind, need: 0, back: 0, sure: 0 };
    r.need += need;
    r.back += back;
    r.sure += sure;
    list.set(id, r);
  };
  /** n plants or animals every `hours`, of which `rate` come back. */
  const again = (id, kind, n, hours, rate) => {
    const rounds = week ? (7 * 24) / hours : 1;
    add(id, kind, n * rounds, n * rounds * rate, backLo(Math.max(1, Math.round(n * rounds)), rate));
    return rounds;
  };
  for (const { p } of planted()) {
    if (p.type === "house") {
      const h = houseCalc(p);
      if (p.lab) add(`T${h.J}_JOURNAL_${p.lab}_EMPTY`, "journal", h.n); // they come back empty
    } else if (p.type === "pasture") {
      const a = LIVE.find((x) => x.k === p.k);
      const r = livestock(a, p.mode, fx(p));
      const food = r.plantUnitsDay * (r.feed?.fav ? 0.5 : 1);
      const days = r.mode === "prod" ? (week ? 7 : 1) : (again(a.id, "baby", 9, r.growH, r.off) * r.growH) / 24;
      if (r.feed) add(r.feed.id, "food", food * days);
    } else if (p.type === "kennel") {
      const a = PETS.find((x) => x.id === p.id);
      const r = pet(a, fx(p));
      const rounds = again(a.id, "baby", r.slots, r.growH, r.off);
      if (r.foodItem) add(r.foodItem.id, "food", ((r.slots * r.nut) / r.foodItem.nut) * rounds);
    } else {
      const s = SEEDS.find((x) => x.k === p.k);
      const c = crop(s, fx(p));
      own[s.id] = (own[s.id] || 0) + c.harvest * again(s.seed, "seed", 9, 22, c.back);
    }
  }
  return [...list.values()]
    .map((r) => {
      const have = +S.have?.[r.id] || 0;
      const there = have + (r.kind === "food" ? own[r.id] || 0 : 0);
      const missing = (back) => Math.max(0, Math.ceil(r.need - back - there - 1e-9));
      return { ...r, have, buy: missing(r.back), safe: missing(r.sure), p: buyP(r.id).p || 0 };
    })
    .sort((a, b) => b.buy * b.p - a.buy * a.p || b.need - a.need);
}

const journalName = (id) => {
  const [, tier, k] = /^(T\d)_JOURNAL_(\w+)_EMPTY$/.exec(id);
  return `${tier} ${LAB.find((l) => l.k === k).name} journal`;
};
function shopHTML() {
  const needs = shopNeeds();
  if (!needs.length) return "";
  const line = (r) => {
    const amount = r.buy ? `${fmtInt(r.buy)} for ${fmt(r.buy * r.p)}${r.safe > r.buy ? `, ${fmtInt(r.safe)} to be safe` : ""}` : "Enough";
    return `<div class="ln sh8"><img src="${icon(r.id, 64)}" alt=""><button class="tx" data-click="openItem('${r.id}')"><b>${r.kind === "journal" ? journalName(r.id) : nm(r.id)}</b><small>${amount}</small></button><label title="How many you already have">Have<input type="number" min="0" value="${r.have || ""}" placeholder="0" data-change="setHave('${r.id}',this.value)"></label></div>`;
  };
  const buy = needs.filter((r) => r.buy);
  const enough = needs.filter((r) => !r.buy);
  const week = S.shopH === "week";
  return `<div class="big8"><b>${fmt(buy.reduce((a, r) => a + r.buy * r.p, 0))}</b><span>to buy</span></div><div class="seg fill"><button class="${week ? "" : "on"}" data-click="setShopH('round')">Next round</button><button class="${week ? "on" : ""}" data-click="setShopH('week')">7 days</button></div>
  <div class="lst">${buy.map(line).join("")}</div>${enough.length ? more(`${enough.length} you have enough of`, `<div class="lst">${enough.map(line).join("")}</div>`) : ""}`;
}

// ---- reminders: messages of the browser while the page is open in a tab

const remind = () => (S.remind ??= { on: false, ready: true, alerts: true, quiet: true });
const allowed = () => ("Notification" in window ? Notification.permission : "denied");
export const remindOn = () => remind().on && allowed() === "granted";

export function renderBell() {
  const on = remindOn();
  const bell = $("#bellBtn");
  bell.classList.toggle("todo", !on);
  bell.title = on ? "Reminders are on" : "Reminders are off";
}

function openRemind() {
  const r = remind();
  const perm = allowed();
  const send = {
    denied: '<div class="sub8">Your browser blocks messages from this page. Allow them in the site settings of the browser.</div>',
    default: '<button class="btn primary wide" data-click="askNotify()">Allow messages</button>',
    granted: `${swRow(r.on, "Send me messages", "On this device", `setRemind('on',${!r.on})`)}<button class="btn wide" data-click="testNote()">Send a test</button>`
  }[perm];
  const count = S.alerts?.length || 0;
  openDr(`<span class="rmdr"></span><div class="dr-h"><div><div class="t">Reminders</div><div class="s">A message when your island needs you.</div></div><button class="x" data-click="closeDr()" title="Close"><span class="ms">close</span></button></div>
    <div class="set8">${send}</div>
    <div class="set8">${swRow(r.ready, "Something is ready", "Crops, animals and journals", `setRemind('ready',${!r.ready})`)}${swRow(r.alerts, "Price alerts", count ? `${count} set` : "Set one on any item", `setRemind('alerts',${!r.alerts})`)}${swRow(r.quiet, "Quiet at night", "23:00 to 08:00", `setRemind('quiet',${!r.quiet})`)}</div>
    ${count ? `<div class="alist">${S.alerts.map(alertRow).join("")}</div>` : ""}<div class="sub8">Messages come while this page is open in a tab.</div>`);
}
function remindChanged() {
  save();
  scheduleNotes();
  renderIns();
  renderBell();
  if ($("#drawer.show .rmdr")) openRemind();
}
async function askNotify() {
  if ((await Notification.requestPermission()) === "granted") remind().on = true;
  if (ui.root) remindChanged();
}

function send(title, body, img) {
  try {
    new Notification(title, { body, icon: icon(img, 64) });
  } catch {
    // Android only allows messages from a service worker: show it on the page
    toast(`<b>${title}</b> ${body}`, 6000);
  }
}

/** Moves a time between 23:00 and 08:00 to the morning. */
function afterNight(time) {
  const d = new Date(time);
  if (d.getHours() < 23 && d.getHours() >= 8) return time;
  if (d.getHours() >= 23) d.setDate(d.getDate() + 1);
  return d.setHours(8, 0, 0, 0);
}
/** The longest a browser's timer can wait, about 24 days. */
const WAIT_MAX_MS = 2 ** 31 - 1;
let waiting = [];
/** Sets the messages, one per minute something gets ready; called after every change. */
export function scheduleNotes() {
  waiting.forEach(clearTimeout);
  waiting = [];
  if (ui.visit || !remindOn()) return;
  const r = remind();
  if (r.alerts) tellAlerts();
  if (!r.ready) return;
  const at = new Map();
  for (const row of islandTotals(S.city).rows) {
    const t = timerOf(row.kind, row.i);
    if (!t) continue;
    // also what got ready in the night, or seconds ago, and was not told yet
    const ready = Date.now() + t.left + ui.lapse * 3600e3;
    const minute = Math.ceil((r.quiet ? afterNight(ready) : ready) / 60000);
    const wait = minute * 60000 - Date.now();
    if (wait <= 0 || wait > WAIT_MAX_MS) continue;
    at.set(minute, [...(at.get(minute) ?? []), row]);
  }
  const city = S.city;
  for (const [minute, rows] of at) {
    const names = [...new Set(rows.map((x) => x.name))].join(", ");
    waiting.push(later(() => send(`${city} island`, `Ready to harvest: ${names}`, rows[0].img), minute * 60000 - Date.now()));
  }
}

// ---- price alerts, checked with every new price list

function alertState(a) {
  const now = a.side === "above" ? sellP(a.id).p : buyP(a.id).p;
  return { now, hit: now != null && (a.side === "above" ? now >= a.price : now <= a.price) };
}
/** Tells about alerts whose price is there, once until it is gone again. */
function tellAlerts() {
  for (const a of S.alerts ?? []) {
    const { now, hit } = alertState(a);
    if (now == null) continue; // no price (yet): nothing to say about it
    if (hit && !a.told) send(nm(a.id), a.side === "above" ? `Sells for ${fmt(now)} now` : `Costs ${fmt(now)} now`, a.id);
    a.told = hit;
  }
}

let side = "above";
export function alertBlk(id) {
  const mine = (S.alerts ?? []).flatMap((a, i) => (a.id === id ? [alertRow(a, i)] : []));
  const sell = sellP(id).p;
  const buy = buyP(id).p;
  const start = Math.round(side === "above" ? (sell || 0) * 1.1 : (buy || 0) * 0.9);
  return `<div id="alertBlk">${blk(
    "Price alert",
    `<div class="alf"><div class="seg fill"><button class="${side === "above" ? "on" : ""}" data-click="alertSide('${id}','above')">Sell price above</button><button class="${side === "below" ? "on" : ""}" data-click="alertSide('${id}','below')">Buy price below</button></div>
    <div class="alr"><input type="number" id="alP" min="1" aria-label="Price" value="${start || ""}"><button class="btn primary" data-click="addAlert('${id}')">Set alert</button></div>
    <div class="sub8">Now: sell ${fmt(sell)}, buy ${fmt(buy)}</div></div>${mine.length ? `<div class="alist">${mine.join("")}</div>` : ""}`
  )}</div>`;
}
function alertRow(a, i) {
  const { now, hit } = alertState(a);
  return `<div class="al-r"><img src="${icon(a.id, 48)}" alt=""><button class="tx" data-click="openItem('${a.id}')"><b>${nm(a.id)}</b><small>${a.side === "above" ? "sell above" : "buy below"} ${fmt(a.price)}, now ${fmt(now)}</small></button><em class="${hit ? "hit" : ""}">${hit ? "Now!" : "waiting"}</em><button class="ib" data-click="delAlert(${i})" title="Remove"><span class="ms">close</span></button></div>`;
}
function showAlert(id) {
  openItem(id);
  $("#alertBlk").scrollIntoView({ block: "center" });
}

register({
  openBoard,
  tickTask,
  openRemind,
  askNotify: () => void askNotify(),
  testNote: () => send(`${S.city} island`, "This is how a reminder looks.", "T1_CARROT"),
  setRemind(k, on) {
    remind()[k] = on;
    remindChanged();
  },
  setHave(id, n) {
    (S.have ??= {})[id] = Math.max(0, Math.round(+n || 0));
    save();
    renderIns();
  },
  setShopH(v) {
    S.shopH = v;
    save();
    renderIns();
  },
  alertSide(id, v) {
    side = v;
    showAlert(id);
  },
  addAlert(id) {
    const price = Math.round(+$("#alP").value || 0);
    if (price <= 0) return;
    const a = { id, side, price };
    a.told = alertState(a).hit;
    (S.alerts ??= []).push(a);
    save();
    showAlert(id);
  },
  delAlert(i) {
    const [a] = S.alerts.splice(i, 1);
    save();
    if ($("#drawer.show .rmdr")) openRemind();
    else showAlert(a.id);
  }
});
