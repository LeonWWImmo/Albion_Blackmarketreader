// The panel beside the island: the island itself, one spot, the merchant.
import { CITIES, EMPTY_HOUSE, HOUSE_LAB, LIVE, PETS, PLOTS, SEEDS, STATIONS, TYPE_NAME, spotCost, stationImg, stationMake, stationMats, stationOf } from "../core/data.js";
import { OPT, bestOf, crop, focusGain, houseCalc, islandTotals, livestock, pet, planName, prodWord, storeVal, timerOf } from "../core/calc.js";
import { big, dur, esc, fmt, fmtInt, icon, mny, nm, signed } from "../core/format.js";
import { buyPrice, matCost } from "../core/market.js";
import { LV, P, S, ST, chOf, fx, openSpots, storeOf } from "../core/state.js";
import { register } from "./actions.js";
import { clearSel, update } from "./app.js";
import { chests8 } from "./chests.js";
import { buyCell, closePop, facts, inf, line8, link8, more, opts8, pop8, row, secI, sellCell, spotHead } from "./kit.js";
import { isDemo } from "./demo.js";
import { liveStrip, readerSays } from "./live.js";
import { places } from "./chestView.js";
import { openRoute } from "../core/places.js";
import { myRank } from "./ranking.js";
import { FOCUS_A_DAY, laborers } from "./spots.js";
import { trophies } from "../core/trophies.js";
import { tasksLeft } from "./today.js";
import { remindOn } from "./remind.js";

const growText = (h) => (h >= 48 ? `${Math.round(h / 24)} days` : `${h} h`);
/** A city's crest as in the other tools; Brecilien has none. */
const crest = (city) => `<i class="cr8">${city === "Brecilien" ? "" : `<img src="/picture/crests/${city.toLowerCase().replace(/ /g, "-")}.webp" alt="">`}</i>`;
const plural = (n, one) => `${n} ${one}${n === 1 ? "" : "s"}`;

// ---- the island

export function islandHTML() {
  const t = islandTotals(S.city);
  const spots = openSpots(S.city);
  const head = `<div class="top8"><button class="city8" data-click="pickCity(this)" data-pop>${crest(S.city)}${S.city}<span class="ms">expand_more</span></button><button class="lv8" data-click="pickLevel(this)" data-pop>Level ${LV[S.city]}<span class="ms">expand_more</span></button></div>${liveStrip()}${missingStrip()}${roundStrip()}`;
  if (!t.rows.length)
    return `${head}<div class="emp"><b>Nothing here yet</b><p>Bring your real island from Albion, or click a free spot and plan it yourself.</p><button class="btn primary wide pc9" data-click="openReader()">Show my real island</button><button class="btn wide" data-click="autoFill()">Fill with test</button></div>${placesHTML()}`;
  const paid = t.profit > 0 ? `, paid back in ${Math.ceil(t.setup / t.profit)} days` : "";
  return `${head}<div>${big(t.profit, `${mny(t.profit * 30)} a month${paid}`)}</div>${nextHTML(t)}${spotList(t.rows, spots)}${isDemo() ? '<button class="tl8" data-click="keepDemo()">Keep this demo as my plan</button>' : ""}${focusBar(t.focus)}${placesHTML()}`;
}

/** What stands on the island; the same thing on several spots is one line. */
function spotList(rows, spots) {
  const groups = new Map();
  for (const r of rows) {
    const g = groups.get(r.name + r.img) ?? { ...r, sum: 0, at: [] };
    g.sum += r.v;
    g.at.push(r.i);
    groups.set(r.name + r.img, g);
  }
  const list = [...groups.values()].sort((a, b) => b.sum - a.sum);
  const free = spots - rows.length;
  const open = P[S.city].farm.slice(0, spots).flatMap((p, i) => (p ? [] : [i]));
  const long = list.length > 7;
  const lines = (long && !S.all8 ? list.slice(0, 6) : list).map((g) => {
    const tier = / house/.test(g.sub) ? ` <i>${g.sub.slice(0, 2)}</i>` : "";
    const count = g.at.length > 1 ? ` <i>×${g.at.length}</i>` : "";
    return line8(g.img, g.name + tier + count, g.empty ? "No laborers" : "", g.empty ? "" : signed(g.sum), `cycleSpot('${g.at.join()}')`);
  });
  if (free > 0) lines.push(`<button class="ln fr" data-click="cycleSpot('${open.join()}')"><span class="pl"><span class="ms">add</span></span><span class="tx"><b>${plural(free, "free spot")}</b></span></button>`);
  return `<div class="lst">${lines.join("")}</div>${long ? `<button class="tl8 al8" data-click="showAll()">${S.all8 ? "Show less" : `Show all ${list.length}`}</button>` : ""}`;
}

function focusBar(used) {
  const max = S.premium ? FOCUS_A_DAY : 0;
  const { focus } = readerSays();
  if (!used && !max) return "";
  const over = used > max;
  const tip = `You get ${fmtInt(max)} focus a day${S.premium ? " with premium" : ""}. Over the limit, the last spots run without focus.`;
  return `<div class="foc"><div><span class="tp" tabindex="0" data-tip="${tip}">Focus</span><span class="${over ? "wrn" : ""}">${fmtInt(used)} of ${fmtInt(max)}</span></div><i><em style="width:${max ? Math.min(100, (used / max) * 100) : 0}%"></em></i>${focus ? `<small>In the game you had ${fmtInt(focus.now)} of ${fmtInt(focus.max)} when you got here</small>` : ""}${over && max ? '<button class="tl8" data-click="focusBest()">Use it where it pays most</button>' : ""}</div>`;
}

/** The next harvest, or what is ready now. */
function nextHTML(t) {
  const on = t.rows.flatMap((r) => {
    const tm = timerOf(r.kind, r.i);
    return tm ? [{ name: r.name, left: tm.left }] : [];
  });
  on.sort((a, b) => a.left - b.left);
  const ready = on.filter((r) => r.left <= 0);
  if (ready.length)
    return `<div class="nx go"><div><b>${ready.length} ready to harvest</b><small>${[...new Set(ready.map((r) => r.name))].slice(0, 3).join(", ")}</small></div><button class="btn primary" data-click="harvestAll()">Harvested</button></div>`;
  if (on.length) return `<div class="nx"><div><b>Next in ${dur(on[0].left)}</b><small>${on[0].name}</small></div>${remindOn() ? "" : '<button class="btn" data-click="openRemind()">Remind me</button>'}</div>`;
  return '<div class="nx"><div><b>Just planted?</b><small>Start the harvest timers</small></div><button class="btn" data-click="startAll(false)">Start</button></div>';
}

function placesHTML() {
  const chests = Object.values(ST[S.city] || {}).reduce((n, s) => n + s.chests.length, 0);
  const bank = storeVal(storeOf("bank"));
  const rank = myRank();
  return `<div class="pls">${link8("Chests", chests, "openCv()")}${link8("To do", tasksLeft() || "", "openBoard()")}${link8("Bank", bank ? fmt(bank) : "", "openBank()")}${link8("Ranking", rank && `#${rank}`, "openRank()")}${link8("Battle trophies", trophies.kills.length, "openHall()")}${link8("Guild island", "", "openGuild()")}</div>`;
}

/** Chests the game shows but nobody opened yet, while it is connected: the way to them. */
function missingStrip() {
  if (!readerSays().on) return "";
  const n = openRoute(places(), S.city).reduce((sum, s) => sum + s.chests.length, 0);
  return n ? `<div class="nx"><div><b>${plural(n, "chest")} left to open</b><small>The shortest way is on the map</small></div><button class="btn" data-click="cvMissing()">Show me</button></div>` : "";
}
/** Where one is on a harvest round over several islands. */
function roundStrip() {
  const r = S.round;
  if (!r || r.L.length < 2) return "";
  const next = r.L[r.i + 1];
  const who = next && next.ch !== r.L[r.i].ch ? `, ${esc(chOf(next.ch).n)}` : "";
  return `<div class="nx rs8"><div><b>Stop ${r.i + 1} of ${r.L.length}</b><small>${next ? `Next: ${next.c}${who}` : "Last island of the round"}</small></div><button class="btn" data-click="nextStop()">${next ? "Next island" : "Finish"}</button></div>`;
}

const pickCity = (btn) =>
  pop8(
    btn,
    `<button class="mi all8" data-click="closePop();openSea()"><span>All islands</span><span class="ms">map</span></button>${CITIES.map(([n]) => `<button class="mi ${n === S.city ? "on" : ""}" data-click="switchCity('${n}')"><span>${crest(n)}${n}</span><em>${P[n].farm.some(Boolean) ? mny(islandTotals(n).profit) : ""}</em></button>`).join("")}`
  );
const pickLevel = (btn) =>
  pop8(btn, PLOTS.farm.map((n, i) => `<button class="mi ${LV[S.city] === i + 1 ? "on" : ""}" data-click="setLevel(${i + 1})"><span>Level ${i + 1}</span><em>${plural(n, "spot")}</em></button>`).join(""), 180);
function setLevel(level) {
  LV[S.city] = level;
  clearSel();
  closePop();
  update();
}

// ---- one spot

const TYPES = [
  ["farm", "Crops"],
  ["herb", "Herbs"],
  ["pasture", "Animals"],
  ["kennel", "Mounts"],
  ["house", "House"]
];
const kinds = (i, type) => `<div class="seg fill">${TYPES.map(([v, l]) => `<button class="${type === v ? "on" : ""}" data-click="setType(${i},'${v}')">${l}</button>`).join("")}</div>`;

function focusRow(i, p) {
  const g = focusGain(p);
  if (!g.on.f) return "";
  const on = fx(p);
  const text = g.per > 0 ? `${mny(g.on.v - g.off.v)} a day for ${fmtInt(g.on.f)} focus` : "Does not pay off here today";
  return `<button class="tg8" data-click="setFocus(${i},${!on})"><span><b>Use focus</b><small>${text}</small></span><span class="sw ${on ? "on" : ""}"></span></button>`;
}

function timerRow(i, start = "Start it when you plant") {
  const t = timerOf("farm", i);
  const button = (label, main) => `<button class="btn ${main ? "primary" : ""}" data-click="startTimer('farm',${i})">${label}</button>`;
  if (!t) return `<div class="nx"><div><b>No timer</b><small>${start}</small></div>${button("Start")}</div>`;
  if (t.left <= 0) return `<div class="nx go"><div><b>Ready to harvest</b></div>${button("Harvested", true)}</div>`;
  return `<div class="nx"><div><b>Ready in ${dur(t.left)}</b><i class="tb8"><em style="width:${t.frac * 100}%"></em></i></div>${button("Restart")}</div>`;
}

const removeRow = (kind, i) => `<button class="tl8 rm" data-click="removeSpot('${kind}',${i})">Remove from this spot</button>`;
const costs = (rows, open) => more("Costs and sales", `${facts(rows)}<button class="tl8" data-click="${open}">All chances and prices</button>`);

export function spotHTML() {
  const [kind, i] = S.sel;
  const p = P[S.city][kind][i];
  if (kind === "small" || p?.type === "station") return stationHTML(kind, i, p);
  if (!p) return freeHTML(i);
  return { farm: plantHTML, herb: plantHTML, pasture: pastureHTML, kennel: kennelHTML, house: houseHTML }[p.type](i, p) + removeRow("farm", i);
}

/** An empty spot: what earns most of each kind today. */
function freeHTML(i) {
  const lines = TYPES.map(([type, label]) => {
    if (type === "house") {
      const b = bestOf(laborers(6));
      return line8("T6_FURNITUREITEM_BED", label, `Best today: ${b.name}`, signed(b.v), `setType(${i},'house')`);
    }
    const b = bestOf(OPT[type]());
    return line8(b.img, label, `Best today: ${nm(b.img).replace(/ Seeds$|^Baby /, "")}`, signed(b.v), `setType(${i},'${type}')`);
  });
  return `${spotHead("Free spot", "What should stand here?")}<div class="lst">${lines.join("")}${line8(EMPTY_HOUSE, "Empty house", "No laborers, room for chests", "", `emptyHouse(${i})`)}</div>`;
}

function plantHTML(i, p) {
  const s = SEEDS.find((x) => x.k === p.k);
  const c = crop(s, fx(p));
  return `${spotHead(s.name, p.type === "farm" ? "Farm" : "Herb garden", s.id)}<div>${big(c.plotDay, `${fmtInt(c.harvest)} per harvest${c.bonus ? `, ${S.city} bonus included` : ""}`)}</div>${timerRow(i)}
    <div>${kinds(i, p.type)}${opts8(OPT[p.type](), p.k, `setK(${i},`)}</div>${focusRow(i, p)}${costs(
      [
        ["Seed", buyCell(s.seed)],
        ["Seeds back", `${fmt(c.seeds)} of 9`],
        ["Sells for", sellCell(s.id)]
      ],
      `openPlant('${s.k}')`
    )}`;
}

function pastureHTML(i, p) {
  const a = LIVE.find((x) => x.k === p.k);
  const r = livestock(a, p.mode, fx(p));
  const plans = [["best", "Best"], ["sell", "Sell"], ["butcher", "Butcher"], ...(a.prod ? [["prod", prodWord(a)]] : [])];
  return `${spotHead(`${a.short}s`, "Pasture", a.g)}<div>${big(r.value, `${planName(a, r.mode)}${r.mode === "prod" ? "" : `, grown after ${r.growH} h`}`)}</div>${timerRow(i)}
    <div>${kinds(i, p.type)}${opts8(OPT.pasture(), p.k, `setK(${i},`)}</div><div>${secI("What to do with them")}<div class="seg fill">${plans.map(([v, l]) => `<button class="${(p.mode || "best") === v ? "on" : ""}" data-click="setMode(${i},'${v}')">${l}</button>`).join("")}</div></div>${focusRow(i, p)}${costs(
      [
        ["Baby", buyCell(a.id)],
        ["Babies back", `${fmt(9 * r.off)} of 9`],
        ...(r.feed ? [["Food a day", `${fmtInt(r.plantUnitsDay * (r.feed.fav ? 0.5 : 1))} ${r.feed.name.toLowerCase()}`]] : []),
        ["Sells for", sellCell({ butcher: a.meat, prod: a.prod }[r.mode] ?? a.g)]
      ],
      `openAnimal('${a.k}')`
    )}`;
}

function kennelHTML(i, p) {
  const a = PETS.find((x) => x.id === p.id);
  const r = pet(a, fx(p));
  const out = r.way === "mount" ? r.mount.id : a.g;
  return `${spotHead(nm(a.id).replace(/^Baby /, ""), TYPE_NAME[a.b], out)}<div>${big(r.day ?? 0, `${r.slots} animals, grown after ${growText(r.growH)}`)}</div>${timerRow(i)}
    <div>${kinds(i, p.type)}${opts8(OPT.kennel(), p.id, `setPet(${i},`)}</div>${focusRow(i, p)}${costs(
      [
        ["Baby", buyCell(a.id)],
        ["Sells for", sellCell(out)]
      ],
      `openPet('${a.id}')`
    )}`;
}

function houseHTML(i, p) {
  const h = houseCalc(p);
  const journal = (lab, state) => `T${h.J}_JOURNAL_${lab}_${state}`;
  const choices = laborers(p.t).map((l) => ({ k: l.k, img: journal(l.k, "FULL"), label: l.name, v: l.v }));
  const nobody = `<button class="${p.lab ? "" : "on"}" data-click="setLab(${i},null)"><span class="pl"><span class="ms">person_off</span></span><span><b>Nobody</b><small>Empty house</small></span></button>`;
  const head = p.lab
    ? `${spotHead(`T${p.t} house`, plural(h.n, h.l.name), journal(p.lab, "FULL"))}<div>${big(h.day, `${plural(h.n, `T${h.J} journal`)} a day`)}</div>${timerRow(i, "Start it with the journals")}`
    : spotHead(`T${p.t} house`, "No laborers", EMPTY_HOUSE);
  const tables = Math.ceil(h.n / (p.t <= 4 ? 4 : 6));
  const cost = fmt(spotCost(p, buyPrice));
  return `${head}${chests8(`farm${i}`)}
    <div>${secI("House level")}<div class="seg fill">${[2, 3, 4, 5, 6, 7, 8].map((t) => `<button class="${p.t === t ? "on" : ""}" data-click="setTier(${i},${t})">T${t}</button>`).join("")}</div></div>
    <div>${secI("Laborers", `Room for ${HOUSE_LAB[p.t - 2]}. Or leave the house empty and use it for chests.`)}${opts8(choices, p.lab, `setLab(${i},`).replace('<div class="op8">', `<div class="op8">${nobody}`)}</div>${
      p.lab
        ? more(
            "Costs and returns",
            `${facts([
              ["Empty journal", buyCell(journal(p.lab, "EMPTY"))],
              ["Full journal", buyCell(journal(p.lab, "FULL"))],
              [`${plural(h.n, "bed")}, ${plural(tables, "table")}, journals and the house`, cost]
            ])}<button class="tl8" data-click="openLab('${p.lab}',${h.J})">What the journals give back</button>`
          )
        : more("Costs", facts([["The house", cost]]))
    }`;
}

function stationHTML(kind, i, p) {
  if (!p)
    return `${spotHead("Small spot", "For a crafting station")}<div class="list">${STATIONS.map((d) =>
      row(stationImg({ k: d.k, t: 6 }), d.n, d.what, `<span class="dim">≈ ${fmt(matCost(stationMats({ k: d.k, t: 6 })))}</span>`, `setStation(${i},'${d.k}',6)`)
    ).join("")}</div><div class="note">Your own station: no city fee, you only feed it. ${inf("Island stations have no production bonus (city stations 18 %). Worth it when you craft a lot here, close to your farms.")}</div>`;
  const d = stationOf(p.k);
  const mats = stationMats(p);
  const tiers = [2, 3, 4, 5, 6, 7, 8].filter((t) => t >= (d.min || 2));
  return `${spotHead(d.n, kind === "small" ? `${d.fixed ? "" : `T${p.t}, `}small spot ${i + 1}` : d.fixed ? "Station" : `T${p.t}`, stationImg(p))}<div class="sub8">${d.what}</div>${
    d.fixed || kind !== "small" ? "" : `<div class="tiers">${tiers.map((t) => `<button class="${p.t === t ? "on" : ""}" data-click="setStation(${i},'${d.k}',${t})">T${t}</button>`).join("")}</div>`
  }<div class="ans"><b>${fmt(matCost(mats))}</b><span>to build once</span></div>
    <div>${secI("Materials", "Bought at today's prices.")}<div class="matg">${mats.map(([id, n]) => `<div><img src="${icon(id, 64)}" alt=""><b>${fmtInt(n)}</b><span>${nm(id)}</span></div>`).join("")}</div></div>
    <div>${secI("It crafts", "What you can make here. The tier caps what you can craft.")}<div class="matg">${stationMake(p).map((id) => `<div class="click" data-click="openItem('${id}')"><img src="${icon(id, 64)}" alt=""><span>${nm(id)}</span></div>`).join("")}</div></div>${more(
      "How it works",
      '<div class="note">You pay no usage fee at your own station, you only keep it fed (it stores up to 795,000 nutrition). Island stations have no production bonus; city stations have 18 %. Our Food &amp; Potions and Crafting calculators show what pays off to craft.</div>'
    )}${removeRow(kind, i)}`;
}

// ---- the merchant

export function merchantHTML() {
  const goods = [...SEEDS.map((s) => [s.seed, `${s.name} seeds`]), ...LIVE.map((a) => [a.id, nm(a.id)]), ...PETS.filter((a) => a.npc).map((a) => [a.id, nm(a.id)])];
  return `${spotHead("Farming Merchant", "Market price where it is cheaper")}<div class="lst">${goods.map(([id, name]) => line8(id, name, "", buyCell(id), `openItem('${id}')`)).join("")}</div>`;
}

register({ pickCity, pickLevel, setLevel });
