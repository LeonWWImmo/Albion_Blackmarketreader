// The day's work: the shopping list and tasks to tick.
import { LAB, LIVE, PETS, SEEDS } from "../core/data.js";
import { backLo, crop, focusGain, houseCalc, livestock, pet, timerOf } from "../core/calc.js";
import { fmt, fmtInt, icon, nm } from "../core/format.js";
import { buyP } from "../core/market.js";
import { P, S, fx, openSpots, save, ui } from "../core/state.js";
import { register } from "./actions.js";
import { clearSel, renderIns, update } from "./app.js";
import { more, secI, spotHead } from "./kit.js";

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

register({
  openBoard,
  tickTask,
  setHave(id, n) {
    (S.have ??= {})[id] = Math.max(0, Math.round(+n || 0));
    save();
    renderIns();
  },
  setShopH(v) {
    S.shopH = v;
    save();
    renderIns();
  }
});
