// The tables: what plants, animals, mounts and journals earn, what an island costs, the market.
// Only the one on screen is drawn.
import { BUILD, GUILD_PLOTS, HOUSE_LAB, ISLAND_FIRST, ISLAND_GUILD, ISLAND_STD, LAB, LIVE, PETS, PLOTS, SEEDS, STATIONS, houseMats, npcPrice, stationImg, stationMats } from "../core/data.js";
import { crop, cropSPF, labor, livestock, pet, planName, thinPet } from "../core/calc.js";
import { fmt, fmtInt, icon, mny, nm, signed } from "../core/format.js";
import { buyP, matCost, priceCat, pricedIds } from "../core/market.js";
import { S } from "../core/state.js";
import { register } from "./actions.js";
import { $, $$, buyCell, row, sellCell, td8 } from "./kit.js";

const table = (id, heads, rows) => {
  $(`#${id}`).innerHTML = `<thead><tr>${heads.map((h) => `<th>${h}</th>`).join("")}</tr></thead><tbody>${rows.join("")}</tbody>`;
};
const tr = (click, cells, className = "") => `<tr class="clk ${className}" data-click="${click}">${cells.map((c) => `<td>${c}</td>`).join("")}</tr>`;
/** Marks the chosen button of a filter. */
const mark = (id, value) => $$(`#${id} button`).forEach((b) => b.classList.toggle("on", b.dataset.v === value));

/** The switches above the profit tables: they change every number in them. */
function switches(tab) {
  $(`#view-${tab} .fbarhost`).innerHTML = `<div class="fb8"><button class="tg8 in" data-click="setWater(${!S.water})"><b>Focus</b><span class="sw ${S.water ? "on" : ""}"></span></button><button class="tg8 in" data-click="setPrem(${!S.premium})"><b>Premium</b><span class="sw ${S.premium ? "on" : ""}"></span></button><button class="tl8" data-click="openSpecs()">Your specs</button></div>`;
}

function renderCrops() {
  switches("crops");
  mark("cropFilter", S.cropFilter);
  const rows = SEEDS.filter((s) => S.cropFilter === "all" || s.kind === S.cropFilter).map((s) => ({ s, c: crop(s) }));
  table(
    "cropTbl",
    ["Plant", "Seed", "Sells for", "Seeds back", ...(S.water ? ["Silver per focus"] : []), "A day"],
    rows
      .sort((a, b) => b.c.plotDay - a.c.plotDay)
      .map(({ s, c }) => tr(`openPlant('${s.k}')`, [td8(s.id, s.name, `T${s.t}`, c.bonus), buyCell(s.seed), sellCell(s.id), `${fmt(c.seeds)} of 9`, ...(S.water ? [fmtInt(cropSPF(s))] : []), signed(c.plotDay)]))
  );
  tabFind("crops");
}

function renderAnimals() {
  switches("animals");
  table(
    "aniTbl",
    ["Animal", "Baby", "Grown", "Food", "Best use", "A day"],
    LIVE.map((a) => ({ a, r: livestock(a, "best") }))
      .sort((x, y) => y.r.value - x.r.value)
      .map(({ a, r }) => tr(`openAnimal('${a.k}')`, [td8(a.g, a.short, `T${a.t}, ${r.growH} h`), buyCell(a.id), sellCell(a.g), r.feed?.name ?? "–", planName(a, r.best), signed(r.value)]))
  );
  renderFeed();
  tabFind("animals");
}

/** Seconds a grown farm animal lives on one nutrition. */
const ADULT_SPN = 91.67;
function renderFeed() {
  const a = LIVE.find((x) => x.k === S.feedA);
  const adult = S.feedStage === "adult";
  const nutrition = (S.feedN * 86400) / (adult ? ADULT_SPN : a.spn);
  const foods = SEEDS.flatMap((s) => {
    const { p, src } = buyP(s.id);
    const fav = s.id === a.fav;
    const n = nutrition / (fav ? 96 : 48);
    return p == null ? [] : [{ s, fav, n, p, src, cost: n * p }];
  });
  const line = (o, i) =>
    row(o.s.id, `${fmtInt(o.n)}× ${o.s.name}`, o.fav ? "Favourite, counts double" : "", `<div class="pc"><b class="${i ? "" : "pos"}">${fmt(o.cost)}</b><i>a day</i><small>${fmt(o.p)} each, ${o.src === "npc" ? "NPC" : "market"}</small></div>`);
  $("#feed").innerHTML = `<div class="fd8"><div><h3>Feed calculator</h3><p>How much do they eat a day?</p></div>
    <div class="picks">${LIVE.map((x) => `<button class="pick ${x === a ? "on" : ""}" data-click="feedAnimal('${x.k}')"><img src="${icon(x.id, 48)}" alt="">${x.short}</button>`).join("")}</div>
    <div class="fdn"><div class="num-in"><button data-click="feedCount(${S.feedN - 1})" aria-label="One less">−</button><input type="number" min="1" aria-label="Animals" value="${S.feedN}" data-change="feedCount(this.value)"><button data-click="feedCount(${S.feedN + 1})" aria-label="One more">+</button></div>
    <div class="seg">${[["baby", "Babies"], ["adult", "Adults"]].map(([v, l]) => `<button class="${S.feedStage === v ? "on" : ""}" data-click="feedStage('${v}')">${l}</button>`).join("")}</div></div></div>
    <div class="list">${foods.sort((x, y) => x.cost - y.cost).slice(0, 4).map(line).join("")}</div>`;
}

function renderMounts() {
  switches("mounts");
  mark("moFilter", S.moFilter);
  const rows = PETS.filter((a) => S.moFilter === "all" || a.group === S.moFilter).map((a) => {
    const r = pet(a);
    return { a, r, odd: thinPet(a, r) };
  });
  const value = (x) => x.r.day ?? -1e15;
  table(
    "moTbl",
    ["Mount", "Baby", "Grows", "Sells for", "Each", "A day"],
    rows
      .sort((x, y) => x.odd - y.odd || value(y) - value(x))
      .map(({ a, r, odd }) => {
        const out = r.way === "mount" ? r.mount.id : a.g;
        const grows = r.growH >= 48 ? `${Math.round(r.growH / 24)} days` : `${r.growH} h`;
        return tr(`openPet('${a.id}')`, [td8(out, nm(a.id), `T${a.t}`), buyCell(a.id), grows, sellCell(out), r.each != null ? mny(r.each) : "–", r.day != null ? signed(r.day) : "–"], odd ? "thn" : "");
      })
  );
  tabFind("mounts");
}

const JOURNALS = {
  fill: ["profitFill", "What one journal brings when you fill it yourself. It comes back empty, so you buy it only once."],
  full: ["profitFull", "What it brings minus a full journal from the market, with the empty one sold again."]
};
const WORK = { gather: "Gatherer, raw resources", craft: "Crafter, refined materials", merc: "Gives silver" };
function renderLab() {
  if (!JOURNALS[S.labMode]) S.labMode = "fill";
  mark("labMode", S.labMode);
  const [field, text] = JOURNALS[S.labMode];
  $("#labSub").textContent = `${text} What comes back is random, these are averages.`;
  const tiers = [2, 3, 4, 5, 6, 7, 8];
  const labs = LAB.filter((l) => l.kind !== "fish").map((l) => ({ l, cells: tiers.map((J) => labor(l, J)) }));
  const top = Math.max(1, ...labs.flatMap(({ cells }) => cells.map((r) => Math.abs(r?.[field] ?? 0))));
  const cell = (r) => {
    const v = r?.[field];
    if (v == null) return '<td class="c"><div class="dim">–</div></td>';
    const k = Math.min(1, Math.abs(v) / top);
    const bg = v >= 0 ? `color-mix(in srgb, var(--pos) ${Math.round(k * 30)}%, transparent)` : `color-mix(in srgb, var(--neg) ${Math.round(6 + k * 24)}%, transparent)`;
    return `<td class="c"><div class="${v >= 0 ? "pos" : "neg"}" style="background:${bg}" title="Average back: ${fmtInt(r.val)}, click for the range">${fmt(v, true)}</div></td>`;
  };
  $("#labTbl").innerHTML = `<thead><tr><th>Laborer</th>${tiers.map((t) => `<th class="c">T${t}</th>`).join("")}</tr></thead><tbody>${labs
    .map(({ l, cells }) => {
      const best = cells.reduce((b, r, i) => ((r?.[field] ?? -Infinity) > (cells[b]?.[field] ?? -Infinity) ? i : b), 0);
      return `<tr class="clk" data-click="openLab('${l.k}')"><td>${td8(`T${tiers[best]}_JOURNAL_${l.k}_FULL`, l.name, WORK[l.kind])}</td>${cells.map(cell).join("")}</tr>`;
    })
    .join("")}</tbody>`;
  tabFind("laborers");
}

function renderCosts() {
  mark("costMode", S.costMode);
  const levels = { first: ISLAND_FIRST, std: ISLAND_STD, guild: ISLAND_GUILD }[S.costMode];
  const T = S.costT;
  let sum = 0;
  const island = levels.map((price, i) => `<tr><td><b>Level ${i + 1}</b></td><td>${(S.costMode === "guild" ? GUILD_PLOTS : PLOTS).farm[i]}</td><td>${fmt(price)}</td><td><b class="num">${fmt((sum += price))}</b></td></tr>`);
  const line = (img, name, sub, mats) =>
    `<tr><td>${td8(img, name, sub)}</td><td><span class="mats">${mats.map(([id, n]) => `<span title="${nm(id)}"><img src="${icon(id, 48)}" alt="" loading="lazy">${fmtInt(n)}</span>`).join("")}</span></td><td><b class="num">${fmt(matCost(mats))}</b></td></tr>`;
  const stations = STATIONS.map((d) => {
    const t = Math.max(T, d.min || 2);
    return line(stationImg({ k: d.k, t }), d.fixed ? d.n : `T${t} ${d.n.toLowerCase()}`, "Small spot", stationMats({ k: d.k, t }));
  });
  $("#costBody").innerHTML = `<div class="box"><table><thead><tr><th>Island</th><th>Spots</th><th>Upgrade</th><th>In total</th></tr></thead><tbody>${island.join("")}</tbody></table></div>
    <div class="ph s"><h1>Buildings</h1><div class="seg">${[4, 5, 6, 7, 8].map((t) => `<button class="${t === T ? "on" : ""}" data-click="setCostTier(${t})">T${t}</button>`).join("")}</div></div>
    <div class="box"><table><thead><tr><th>Building</th><th>Materials</th><th>Cost</th></tr></thead><tbody>${[
      line("T1_FARM_CARROT_SEED", "Farm", "9 crops", BUILD.farm),
      line("T2_FARM_AGARIC_SEED", "Herb garden", "9 herbs", BUILD.herb),
      line("T3_FARM_CHICKEN_BABY", "Pasture", "9 animals", BUILD.pasture),
      line("T6_FARM_DIREWOLF_BABY", "Kennel", "4 mounts", BUILD.kennel),
      line(`T${T}_FURNITUREITEM_BED`, `T${T} house`, `${HOUSE_LAB[T - 2]} laborer${HOUSE_LAB[T - 2] === 1 ? "" : "s"}`, houseMats(T)),
      ...stations
    ].join("")}</tbody></table></div>`;
}

const MARKET_CATS = ["seed", "crop", "animal", "mount"];
function renderPrices() {
  mark("pCat", S.pCat);
  const cats = S.pCat === "all" ? MARKET_CATS : [S.pCat];
  const ids = new Set([...pricedIds(), ...SEEDS.map((s) => s.seed), ...LIVE.map((a) => a.id), ...PETS.map((a) => a.id).filter((id) => npcPrice(id) != null)]);
  const found = [...ids].filter((id) => cats.includes(priceCat(id)) && nm(id).toLowerCase().includes(S.pQ)).map((id) => [id, nm(id)]);
  table(
    "pTbl",
    ["Item", "Buy", "Sell"],
    found.sort((a, b) => a[1].localeCompare(b[1])).map(([id, name]) => tr(`openItem('${id}')`, [td8(id, name, `T${id[1]}`), buyCell(id), sellCell(id)]))
  );
}

export const TAB_RENDER = { crops: renderCrops, animals: renderAnimals, mounts: renderMounts, laborers: renderLab, costs: renderCosts, prices: renderPrices };

// ---- search in a table

const TABLES = { crops: "cropTbl", animals: "aniTbl", mounts: "moTbl", laborers: "labTbl" };
const asked = {};
/** Hides the rows without the words of the search; without `text` the last search again. */
function tabFind(tab, text) {
  if (text != null) asked[tab] = text;
  const words = (asked[tab] ?? "").toLowerCase().split(/\s+/).filter(Boolean);
  const el = $(`#${TABLES[tab]}`);
  el.querySelector("tbody.none")?.remove();
  let shown = 0;
  for (const r of el.tBodies[0].rows) {
    // names and words count, numbers do not
    const hay = [...r.cells].map((c) => c.textContent).filter((t, i) => !i || !/\d/.test(t)).join(" ").toLowerCase();
    r.hidden = !words.every((w) => hay.includes(w));
    if (!r.hidden) shown++;
  }
  if (!shown) el.insertAdjacentHTML("beforeend", `<tbody class="none"><tr><td colspan="9">Nothing found here. <button class="tl8" data-click="tabAll('${tab}')">Show all</button></td></tr></tbody>`);
}
function tabAll(tab) {
  asked[tab] = "";
  $(`#view-${tab} input.search`).value = "";
  if (tab === "crops") S.cropFilter = "all";
  if (tab === "mounts") S.moFilter = "all";
  TAB_RENDER[tab]();
}

/** Actions that set one thing and draw their table again. */
const set = (key, draw) => (value) => {
  S[key] = value;
  draw();
};
register({
  tabFind,
  tabAll,
  setCropFilter: set("cropFilter", renderCrops),
  setMountFilter: set("moFilter", renderMounts),
  setLabMode: set("labMode", renderLab),
  setCostMode: set("costMode", renderCosts),
  setCostTier: set("costT", renderCosts),
  setPriceCat: set("pCat", renderPrices),
  findPrice: (text) => set("pQ", renderPrices)(text.trim().toLowerCase()),
  feedAnimal: set("feedA", renderFeed),
  feedStage: set("feedStage", renderFeed),
  feedCount: (n) => set("feedN", renderFeed)(Math.max(1, Math.round(+n) || 1))
});
