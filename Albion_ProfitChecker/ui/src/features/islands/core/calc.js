// What an island earns: crops, herbs, animals, mounts and laborers per spot and day, focus, growth
// times and what it cost to build. All prices are today's (core/market.js).
import { CRAFT_BASE, EMPTY_HOUSE, GATHER_BASE, HOUSE_LAB, ISLAND_FIRST, ISLAND_STD, LAB, LIVE, MERC, MOUNTS, PETS, PLOTS, SEEDS, TYPE_NAME, islandCost, placesFor, spotCost, stationOf } from "./data.js";
import { conv, fmt, fmtInt, nm } from "./format.js";
import { buyP, buyPrice, encPrice, feedFor, itemPrice, mk, priceVersion, sellP, thin } from "./market.js";
import { LV, P, S, ST, TIMERS, chOf, fx, openSpots, ui } from "./state.js";

const seedOf = (k) => SEEDS.find((x) => x.k === k);
const liveOf = (k) => LIVE.find((x) => x.k === k);
const petOf = (id) => PETS.find((x) => x.id === id);
export const labOf = (k) => LAB.find((x) => x.k === k);

/** Harvests a day: everything that grows 22 hours. */
export const cyc = 24 / 22;

export const cropSPF = (s) => {
  const w = crop(s, true),
    d = crop(s, false);
  return w.focusDay ? (w.plotDay - d.plotDay) / w.focusDay : 0;
};

export function labYield(kind, J) {
  return J < 8 ? 1.5 : kind === "craft" ? 1.2 : 1.425;
}

/** "Fletchers", "Mercenaries" */
const laborersOf = (l) => (l.k === "MERCENARY" ? "Mercenaries" : `${l.name}s`);

/** A house whose laborers get the journal one tier below it, with a bed and table of its tier. */
export function houseCalc(p) {
  const J = Math.max(2, p.t - 1);
  if (!p.lab) return { n: 0, l: { k: null, name: "Empty" }, J, yld: 0, r: null, day: 0 };
  const n = HOUSE_LAB[p.t - 2];
  const l = labOf(p.lab);
  // bed and table of the house's tier make laborers fully happy with a journal one tier below; a T2 house has none
  const yld = p.t > 2 ? 1.5 : 1;
  const r = labor(l, J, yld);
  return { n, l, J, yld, r, day: (r?.profitFill ?? 0) * cyc * n };
}

export const prodWord = (a) => (a.prod ? (a.prodName.includes("Egg") ? "Eggs" : "Milk") : null);

export const planName = (a, m) => (m === "sell" ? "Sell grown" : m === "butcher" ? "Butcher" : prodWord(a) || "–");

export const thinPet = (a, r) => thin(mk(r.way === "mount" && r.mount ? r.mount.id : a.g));

export const OPT = {
  farm: () => SEEDS.filter((x) => x.kind === "crop").map((x) => ({ k: x.k, img: x.id, label: x.name.split(" ").pop(), v: crop(x).plotDay })),
  herb: () => SEEDS.filter((x) => x.kind === "herb").map((x) => ({ k: x.k, img: x.id, label: x.name.split(" ").pop(), v: crop(x).plotDay })),
  pasture: () => LIVE.map((x) => ({ k: x.k, img: x.id, label: x.short, v: livestock(x, "best").value })),
  kennel: () =>
    PETS.map((x) => {
      const r = pet(x);
      return { k: x.id, img: x.id, label: nm(x.id).replace(/^Baby /, ""), v: r.day ?? -1e15, thin: thinPet(x, r) };
    }),
};

export const bestOf = (list) => {
  const ok = list.filter((o) => !o.thin && o.v > -1e14);
  return (ok.length ? ok : list).reduce((a, b) => (b.v > a.v ? b : a));
};

export const nfold = (d, n) => {
  let r = [1];
  for (let i = 0; i < n; i++) r = conv(r, d);
  return r;
};

export const binom = (n, q) => {
  const r = [];
  let c = 1;
  for (let k = 0; k <= n; k++) {
    r.push(c * q ** k * (1 - q) ** (n - k));
    c = (c * (n - k)) / (k + 1);
  }
  return r;
};

export const quant = (d, q) => {
  let s = 0;
  for (let i = 0; i < d.length; i++) {
    s += d[i];
    if (s >= q - 1e-9) return i;
  }
  return d.length - 1;
};


/** One island at a glance: silver and focus a day, what it cost, every spot, what it uses up in a week. */
export function islandTotals(city) {
  let profit = 0;
  let focus = 0;
  let need = 0;
  let grow = 0;
  const rows = [];
  const shop = {};
  const use = (id, n) => {
    if (n > 0.05) shop[id] = (shop[id] || 0) + n;
  };
  P[city].farm.slice(0, openSpots(city)).forEach((p, i) => {
    if (!p) return;
    const add = (row) => rows.push({ kind: "farm", i, ...row });
    if (p.type === "station") return;
    if (p.type === "house") {
      const h = houseCalc(p);
      profit += h.day;
      if (!p.lab) return add({ img: EMPTY_HOUSE, name: "Empty house", sub: `T${p.t} house`, v: 0, empty: true });
      add({ img: `T${h.J}_JOURNAL_${p.lab}_FULL`, name: laborersOf(h.l), sub: `T${p.t} house · ${h.n} laborer${h.n > 1 ? "s" : ""}`, v: h.day });
    } else if (p.type === "pasture") {
      const a = liveOf(p.k);
      const r = livestock(a, p.mode, fx(p), city);
      profit += r.value;
      focus += r.focusDay;
      need += r.plantUnitsDay;
      add({ img: a.g, name: `${a.short} pasture`, sub: planName(a, r.mode), v: r.value });
      if (r.mode !== "prod") use(a.id, (9 * Math.max(0, 1 - r.off) * 7 * 24) / r.growH);
      if (r.feed) use(r.feed.id, r.plantUnitsDay * (r.feed.fav ? 0.5 : 1) * 7);
    } else if (p.type === "kennel") {
      const a = petOf(p.id);
      const r = pet(a, fx(p));
      profit += r.day || 0;
      focus += (r.focus * r.slots * 24) / r.growH;
      add({ img: a.id, name: nm(a.id), sub: `${TYPE_NAME[a.b]} · ${r.way === "mount" ? "saddle & sell" : "sell grown"}`, v: r.day || 0 });
      if (r.foodItem) use(r.foodItem.id, (((r.slots * r.nut) / r.foodItem.nut) * 7 * 24) / r.growH);
    } else {
      const s = seedOf(p.k);
      const c = crop(s, fx(p), city);
      profit += c.plotDay;
      focus += c.focusDay;
      grow += c.plants;
      add({ img: s.id, name: s.name, sub: TYPE_NAME[p.type] + (c.bonus ? " · ★ island bonus" : ""), v: c.plotDay });
      use(s.seed, 9 * Math.max(0, 1 - c.back) * 7 * cyc);
    }
  });
  return { profit, focus, need, grow, setup: buildCost(city), rows, shop };
}

/** What the island and everything on it cost. */
export const buildCost = (city) => islandCost(P[city], LV[city], buyPrice, S.first ? ISLAND_FIRST : ISLAND_STD);

/** Silver a day of one spot, null when it is empty or locked. */
export function plotValue(city, kind, i) {
  const p = kind === "farm" && i < openSpots(city) ? P[city].farm[i] : null;
  return !p || p.type === "station" || (p.type === "house" && !p.lab) ? null : spotRes(p, fx(p), city).v;
}

/** Hours until a spot can be harvested again. */
export function cycleH(city, kind, i) {
  const p = P[city][kind][i];
  if (!p || p.type === "station" || (p.type === "house" && !p.lab)) return null;
  if (p.type === "kennel") return pet(petOf(p.id)).growH;
  if (p.type !== "pasture") return 22;
  const r = livestock(liveOf(p.k), p.mode, S.water, city);
  return r.mode === "prod" ? 22 : r.growH;
}

/** The harvest timer of a spot: milliseconds left, hours it takes, how far it is; null without one. */
export function timerOf(kind, i, city = S.city) {
  const start = (TIMERS[city] || {})[kind + i];
  const h = start == null ? null : cycleH(city, kind, i);
  if (!h) return null;
  const left = start + h * 3600e3 - Date.now();
  return { left, h, frac: Math.max(0, Math.min(1, 1 - left / (h * 3600e3))) };
}

export function spotName(p) {
  if (p.type === "station") return stationOf(p.k).n;
  if (p.type === "farm" || p.type === "herb") return seedOf(p.k).name;
  if (p.type === "pasture") return liveOf(p.k).short + " pasture";
  if (p.type === "kennel") return nm(p.id);
  if (!p.lab) return `T${p.t} house`;
  return `T${p.t} house · ${laborersOf(labOf(p.lab))}`;
}

/** The item whose picture stands for a spot. */
export function spotIcon(p) {
  if (p.type === "farm" || p.type === "herb") return seedOf(p.k).id;
  if (p.type === "pasture") return liveOf(p.k).g;
  if (p.type === "kennel") return p.id;
  return p.lab ? `T${Math.max(2, p.t - 1)}_JOURNAL_${p.lab}_FULL` : EMPTY_HOUSE;
}

/** Silver and focus a day of what stands on a spot. */
export function spotRes(p, water, city = S.city) {
  if (p.type === "farm" || p.type === "herb") {
    const c = crop(
      seedOf(p.k),
      water,
      city,
    );
    return { v: c.plotDay, f: c.focusDay || 0 };
  }
  if (p.type === "pasture") {
    const r = livestock(
      liveOf(p.k),
      p.mode,
      water,
      city,
    );
    return { v: r.value, f: r.focusDay || 0 };
  }
  if (p.type === "kennel") {
    const r = pet(
      petOf(p.id),
      water,
    );
    return { v: r.day ?? 0, f: water && r.focus ? (r.focus * r.slots * 24) / r.growH : 0 };
  }
  if (p.type === "house") return { v: houseCalc(p).day, f: 0 };
  return { v: 0, f: 0 };
}

export function focusGain(p, city) {
  const on = spotRes(p, true, city),
    off = spotRes(p, false, city);
  return { on, off, per: on.f > 0 ? (on.v - off.v) / on.f : 0 };
}

export function chestVal(c) {
  return Object.entries(c.items).reduce((a, [k, n]) => a + Math.max(0, n) * (itemPrice(k) || 0), 0);
}

/** The silver the player noted in a place; once the game said how much the character has, only that counts (ledger.js). */
const noted = (s) => (chOf(S.ch)?.money && !ui.visit ? 0 : +s?.silver || 0);
/** What lies in a house or the bank: the items in its chests and the silver. */
export function storeVal(s) {
  return s.chests.reduce((a, c) => a + chestVal(c), 0) + noted(s);
}

/** What is stored on an island, by place (the bank and the houses standing there): [{ key, items, silver, v }]. */
export function storedIn(city) {
  const houses = P[city].farm.slice(0, openSpots(city)).flatMap((p, i) => (p?.type === "house" ? [`farm${i}`] : []));
  return ["bank", ...houses].map((key) => {
    const s = ST[city]?.[key];
    const v = s ? storeVal(s) : 0;
    const silver = noted(s);
    return { key, silver, items: v - silver, v };
  });
}
export const storedSum = (city) => storedIn(city).reduce((sum, x) => sum + x.v, 0);

export function specNodes() {
  return {
    crop: { n: "Crop Farmer", items: SEEDS.filter((s) => s.kind === "crop").map((s) => [s.k, s.name, s.id]) },
    herb: { n: "Herbalist", items: SEEDS.filter((s) => s.kind === "herb").map((s) => [s.k, s.name, s.id]) },
    breed: {
      n: "Animal Breeder",
      items: [
        ["CHICKEN", "Chickens", "T3_FARM_CHICKEN_GROWN"],
        ["GOAT", "Goats", "T4_FARM_GOAT_GROWN"],
        ["GOOSE", "Geese", "T5_FARM_GOOSE_GROWN"],
        ["SHEEP", "Sheep", "T6_FARM_SHEEP_GROWN"],
        ["PIG", "Pigs", "T7_FARM_PIG_GROWN"],
        ["COW", "Cows", "T8_FARM_COW_GROWN"],
        ["HORSE", "Horses", "T5_FARM_HORSE_GROWN"],
        ["OX", "Oxen", "T5_FARM_OX_GROWN"],
        ["RARE", "Rare animals", "T6_FARM_DIREWOLF_GROWN"],
      ],
    },
  };
}

export function specs() {
  if (!S.specs) {
    const v = S.spec ?? 300,
      cat = v >= 200 ? 100 : v >= 150 ? 50 : 0,
      node = v >= 300 ? 100 : v >= 150 ? 50 : 0,
      n = {};
    for (const g of Object.values(specNodes())) for (const [k] of g.items) n[k] = node;
    S.specs = { crop: cat, herb: cat, breed: cat, n };
  }
  return S.specs;
}

export function focusFor(g, key) {
  const sp = specs(),
    cat = g === "crop" ? sp.crop : g === "herb" ? sp.herb : sp.breed;
  return 1000 * Math.pow(0.5, ((+cat || 0) + 2 * (+sp.n[key] || 0)) / 100);
}

export function petKey(a) {
  return /_HORSE_/.test(a.id) ? "HORSE" : /_OX_/.test(a.id) ? "OX" : "RARE";
}

export function crop(s, water = S.water, city = S.city) {
  const bonus = s.cities.includes(city) ? 0.1 : 0,
    y = 4.5 * (S.premium ? 2 : 1) * (1 + bonus),
    back = s.base + (water ? s.bonus : 0);
  const seedP = buyP(s.seed).p,
    seedCost = seedP * Math.max(0, 1 - back),
    surplus = Math.max(0, back - 1),
    sp = sellP(s.seed).p || 0;
  const price = sellP(s.id).p || 0,
    worm = 0.1 * (sellP("T1_WORM").p || 0),
    plant = y * price + worm + surplus * sp - seedCost,
    fe = focusFor(s.kind, s.k);
  return {
    bonus,
    y,
    back,
    seedP,
    seedCost,
    price,
    surplusVal: surplus * sp,
    plantProfit: plant,
    plotDay: plant * 9 * cyc,
    focusEach: fe,
    focusDay: water ? 9 * fe * cyc : 0,
    plants: 9 * y * cyc,
    harvest: 9 * y,
    seeds: 9 * back,
  };
}

export function livestock(a, mode, water = S.water, city = S.city) {
  const f = feedFor(a.fav),
    feedCycle = 864 * (f?.cpn ?? 0),
    off = a.off + (water ? a.bo : 0),
    babyP = buyP(a.id).p,
    // a baby that comes back on top of the own one is sold
    babyCost = babyP * Math.max(0, 1 - off) - Math.max(0, off - 1) * (sellP(a.id).p ?? 0);
  const growH = (a.gt / 3600) * (S.premium ? 0.5 : 1),
    grown = sellP(a.g).p,
    meat = sellP(a.meat).p,
    prod = a.prod ? sellP(a.prod).p : null,
    pBonus = a.prodCity === city ? 0.1 : 0,
    meatEach = 18 * (1 + returnRate(false, a.meatCity === city ? 0.1 : 0)),
    fe = focusFor("breed", a.k);
  const r = {};
  r.sell = grown != null ? ((grown - babyCost - feedCycle) * 9 * 24) / growH : null;
  r.butcher = meat != null ? ((meatEach * meat - craftFee(18 * MEAT_VALUE) - babyCost - feedCycle) * 9 * 24) / growH : null;
  r.prod = prod != null ? (9 * (S.premium ? 2 : 1) * (1 + pBonus) * prod - feedCycle) * 9 * cyc : null;
  const best = Object.entries(r)
      .filter(([, v]) => v != null)
      .sort((x, y) => y[1] - x[1])[0] || ["sell", 0],
    m = mode === "best" || !mode ? best[0] : mode;
  return {
    r,
    best: best[0],
    mode: m,
    value: r[m] ?? 0,
    focusEach: fe,
    focusDay: m !== "prod" && water ? (9 * fe * 24) / growH : 0,
    feed: f,
    feedCycle,
    meatEach,
    off,
    babyP,
    babyCost,
    growH,
    plantUnitsDay: (m === "prod" ? 9 * 864 * cyc : (9 * 864 * 24) / growH) / 48,
    prodDay: a.prod ? 9 * 9 * (S.premium ? 2 : 1) * (1 + pBonus) * cyc : 0,
  };
}

/** What comes back when crafting in a city: 18 % production bonus, 59 % more with focus, `extra` of the city. */
export function returnRate(focus, extra = 0) {
  return 1 - 1 / (1.18 + extra + (focus ? 0.59 : 0));
}

/** Silver per 100 nutrition at a city station: the same default as in the City Crafter. */
export const STATION_FEE = 1000;
const MEAT_VALUE = 40;
const craftFee = (itemValue) => (itemValue * 0.1125 * STATION_FEE) / 100;

/** What a saddle costs: materials minus what comes back, plus the station. Faction tokens never come back. */
export function saddleCost(m, focus = false) {
  const sum = { raw: 0, back: 0, value: 0, miss: false };
  for (const [id, n] of m.mats) {
    const p = buyP(id).p;
    const refined = /^T(\d)_(LEATHER|CLOTH|PLANKS|METALBAR)$/.exec(id);
    if (p == null) sum.miss = true;
    sum.raw += (p ?? 0) * n;
    if (refined) {
      sum.back += (p ?? 0) * n * returnRate(focus);
      sum.value += 2 ** refined[1] * n;
    }
  }
  const fee = craftFee(sum.value);
  return { raw: sum.raw, miss: sum.miss, fee, cost: sum.raw - sum.back + fee };
}

export function pet(a, water = S.water) {
  const growHBase = a.gt / 3600,
    growH = growHBase * (S.premium ? 0.5 : 1),
    nut = a.gt / a.spn,
    slots = placesFor(a);
  let food = null,
    foodItem = null;
  if (a.fc === "plants" || a.fc === "meat") {
    foodItem = feedFor(null, a.fc);
    food = foodItem ? nut * foodItem.cpn : null;
  }
  const babyP = buyP(a.id).p,
    off = a.off + (water ? a.bo * a.cy : 0),
    fEach = focusFor("breed", petKey(a)),
    focus = water ? a.cy * fEach : 0,
    grown = sellP(a.g).p;
  let mount = null;
  for (const m of MOUNTS.filter((m) => m.a === a.g)) {
    const saddle = saddleCost(m),
      sp = sellP(m.id).p;
    if (sp == null || saddle.miss) continue;
    const net = sp - saddle.cost;
    if (!mount || net > mount.net) mount = { ...m, ...saddle, net, sell: sp };
  }
  const outGrown = grown ?? null,
    outMount = mount ? mount.net : null,
    way = outMount != null && (outGrown == null || outMount > outGrown) ? "mount" : "grown",
    out = way === "mount" ? outMount : outGrown;
  // the baby that comes back is the next one; one on top of it is sold
  const each = out != null && babyP != null && food != null ? out - babyP * Math.max(0, 1 - off) + Math.max(0, off - 1) * (sellP(a.id).p ?? 0) - food : null;
  return {
    growH,
    growHBase,
    nut,
    slots,
    food,
    foodItem,
    babyP,
    off,
    focus,
    fEach,
    grown,
    mount,
    way,
    out,
    each,
    day: each != null ? (each * slots * 24) / growH : null,
  };
}

export function bestSaddle(a) {
  let best = null;
  for (const m of MOUNTS.filter((m) => m.a === a.g)) {
    const saddle = saddleCost(m),
      sp = sellP(m.id).p,
      v = (sp ?? 0) - saddle.cost;
    if (!best || v > best.v) best = { ...m, ...saddle, sell: sp, v };
  }
  return best;
}

export function jRolls(l, J) {
  const enc = J >= 4 && l.res !== "ROCK" ? [1889, 100, 10, 1] : [1],
    tot = enc.reduce((a, b) => a + b, 0),
    mats = l.kind === "gather" ? { [l.res]: 1 } : l.res,
    out = [];
  for (const [m, sh] of Object.entries(mats)) enc.forEach((w, e) => out.push({ base: `T${J}_${m}`, e, p: (sh * w) / tot }));
  return out;
}

export function jCount(l, J, y) {
  return (l.kind === "gather" ? GATHER_BASE[J] : CRAFT_BASE[J]) * y;
}

export function labor(l, J, y) {
  y = y ?? labYield(l.kind, J);
  let val = null;
  if (l.kind === "gather" || l.kind === "craft") {
    let ev = 0,
      ok = true;
    for (const r of jRolls(l, J)) {
      const p = encPrice(r.base, r.e);
      if (p == null) {
        ok = false;
        break;
      }
      ev += r.p * p;
    }
    if (ok) val = jCount(l, J, y) * ev;
  } else if (l.kind === "merc") val = MERC[J] * y;
  if (val == null) return null;
  const empty = buyP(`T${J}_JOURNAL_${l.k}_EMPTY`).p,
    full = buyP(`T${J}_JOURNAL_${l.k}_FULL`).p;
  // the laborer hands the journal back empty: filled again it costs nothing more, bought full the empty one is sold
  const resale = sellP(`T${J}_JOURNAL_${l.k}_EMPTY`).p ?? 0;
  return { val, empty, full, resale, profitFill: val, profitFull: full != null ? val - full + resale : null, y };
}

export function jDist(l, J, y) {
  y = y ?? labYield(l.kind, J);
  const key = [l.k, J, y, S.sellMode, S.premium].join();
  if (jDist.v !== priceVersion) jDist.c = {};
  jDist.v = priceVersion;
  if (jDist.c[key]) return jDist.c[key];
  if (l.kind === "merc") {
    const v = MERC[J] * y;
    return (jDist.c[key] = { mean: v, lo: v, hi: v, fixed: true, n: 1, sorted: [v] });
  }
  const rolls = jRolls(l, J).map((r) => ({ ...r, v: encPrice(r.base, r.e) ?? 0 })),
    cum = [];
  let s = 0;
  for (const r of rolls) {
    s += r.p;
    cum.push(s);
  }
  const N = jCount(l, J, y),
    f = Math.floor(N + 1e-9),
    q = N - f,
    R = 2000,
    vals = [];
  let ench = 0,
    seed = 12345;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let k = 0; k < R; k++) {
    const n = f + (rnd() < q ? 1 : 0);
    let v = 0,
      hasE = false;
    for (let j = 0; j < n; j++) {
      const u = rnd() * s;
      let i = 0;
      while (i < cum.length - 1 && u > cum[i]) i++;
      v += rolls[i].v;
      if (rolls[i].e) hasE = true;
    }
    vals.push(v);
    if (hasE) ench++;
  }
  vals.sort((a, b) => a - b);
  const mean = vals.reduce((a, b) => a + b, 0) / R;
  return (jDist.c[key] = { mean, lo: vals[Math.floor(R * 0.1)], hi: vals[Math.floor(R * 0.9)], pE: ench / R, n: N, sorted: vals, rolls });
}

export function yieldShort(city, kind, i) {
  const p = P[city] && P[city][kind][i];
  if (!p || kind !== "farm" || i >= openSpots(city)) return null;
  if (p.type === "farm" || p.type === "herb") {
    const s = seedOf(p.k),
      c = crop(s, fx(p), city);
    return `${fmtInt(c.harvest)} ${s.name.split(" ").pop().toLowerCase()} · ${fmt(c.seeds)} seeds`;
  }
  if (p.type === "pasture") {
    const a = liveOf(p.k),
      r = livestock(a, p.mode, fx(p), city);
    return r.mode === "prod" ? `${fmtInt(r.prodDay)} ${a.prodName.split(" ").pop().toLowerCase()} a day` : `${fmt(9 * r.off)} babies back`;
  }
  if (p.type === "house") {
    if (!p.lab) return null;
    const hc = houseCalc(p);
    return `${hc.n} journal${hc.n > 1 ? "s" : ""} a day`;
  }
  return null;
}

export function binomQ(n, p, q) {
  if (n <= 0 || p <= 0) return 0;
  if (p >= 1) return n;
  let pk = Math.pow(1 - p, n),
    c = pk,
    k = 0;
  while (c < q && k < n) {
    pk = (((pk * (n - k)) / (k + 1)) * p) / (1 - p);
    k++;
    c += pk;
  }
  return k;
}

export function backLo(n, rate) {
  const fl = Math.floor(rate + 1e-9),
    fr = rate - fl;
  return n * fl + binomQ(n, fr, 0.1);
}
