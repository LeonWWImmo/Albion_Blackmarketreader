// The drawer: everything about one item, plant, animal, mount or laborer, and the farming specs.
import { LAB, LIVE, MOUNTS, PETS, SEEDS, marketId, npcPrice } from "../core/data.js";
import { STATION_FEE, bestSaddle, binom, crop, cropSPF, cyc, focusFor, jDist, labYield, labor, livestock, nfold, pet, petKey, planName, quant, saddleCost, specNodes, specs, thinPet } from "../core/calc.js";
import { fmt, fmtInt, icon, nm, pct } from "../core/format.js";
import { SETUP_FEE, buyP, encPrice, mk, priceCat, sellP, taxRate, thin } from "../core/market.js";
import { S } from "../core/state.js";
import { register } from "./actions.js";
import { renderAll } from "./app.js";
import { $, backParts, blk, cityTable, drHead, facts, hist, inf, kpis, ledger, link8, openDr, row, stack } from "./kit.js";
import { alertBlk } from "./remind.js";

/** Chances of a whole number between a and b, all alike. */
const uniform = (a, b) => Array.from({ length: b + 1 }, (_, v) => (v < a ? 0 : 1 / (b - a + 1)));
const tone = (v) => ((v ?? 0) >= 0 ? "pos" : "neg");
const profit = (label, v) => [label, v != null ? fmt(v, true) : "–", tone(v)];
const note = (text) => `<div class="note">${text}</div>`;
const label = (text, html) => `<div><div class="lbl">${text}</div>${html}</div>`;
const growText = (h) => (h >= 48 ? `${Math.round(h / 24)} days` : `${h} h`);

/** "Seeds back": the outcome without and with focus side by side. */
const twoBacks = (dry, wet, watered, unit, units) =>
  `<div class="two">${label("Without focus", stack(backParts(dry, unit, units)))}${label(watered + (S.water ? "" : " (focus off)"), stack(backParts(wet, unit, units)))}</div>`;

function openPlant(k) {
  const s = SEEDS.find((x) => x.k === k);
  const c = crop(s);
  const factor = (S.premium ? 2 : 1) * (1 + c.bonus);
  const amount = (v) => fmtInt(v * factor);
  const one = uniform(3, 6);
  const nine = nfold(one, 9);
  const sure = Math.floor(c.back + 1e-9);
  const extra = c.back - sure;
  const fans = LIVE.filter((a) => a.fav === s.id).map((a) => `${a.short.toLowerCase()}s`);
  const seedsBack =
    extra > 1e-9
      ? label(`Seeds back from 9 plants${S.water ? " (watered)" : ""}`, hist(binom(9, extra), (v) => 9 * sure + v)) +
        note(sure ? `All 9 seeds always come back. Extra seeds on top: ${fmt(9 * extra)} on average.` : `You keep all 9 seeds only ${pct(extra ** 9)} of the time. On average you buy ${fmt(9 * (1 - c.back))} new seeds.`)
      : note(sure ? `Always ${9 * sure} seeds back, ${sure > 1 ? `${9 * (sure - 1)} spare to sell` : "no seeds to buy"}.` : "No seeds come back, buy 9 new ones every time.");
  openDr(
    [
      drHead(s.id, s.name, `T${s.t}, ${s.kind === "crop" ? "farm" : "herb garden"}, ready after 22 h${c.bonus ? `, +10 % on the ${S.city} island` : ""}`),
      kpis([profit("Profit per day", c.plotDay), profit("Per plant", c.plantProfit), ["Harvest per day", fmtInt(c.plants)]]),
      blk(
        "One seed gives",
        hist(one, amount) +
          facts([
            ["Average", `${fmt(4.5 * factor)} ${s.name.split(" ").pop().toLowerCase()}`],
            ["Earthworm too", "10 %"]
          ]),
        S.premium ? "Premium doubles it" : "Premium would double it"
      ),
      blk("Seed back", twoBacks(s.base, s.base + s.bonus, "Watered", "seed", "seeds") + note(`Watering costs ${fmtInt(focusFor(s.kind, s.k))} focus per plant (your specs) and gives ${fmt(cropSPF(s))} silver per focus.`)),
      blk("Whole farm, 9 plants", hist(nine, amount) + note(`8 of 10 harvests give ${amount(quant(nine, 0.1))} to ${amount(quant(nine, 0.9))}, on average ${fmt(40.5 * factor)}.`) + seedsBack),
      blk(
        "Money per day",
        ledger(
          [
            ["Harvest", c.y * c.price * 9 * cyc],
            ["Earthworms", 0.1 * (sellP("T1_WORM").p || 0) * 9 * cyc],
            c.surplusVal && ["Spare seeds", c.surplusVal * 9 * cyc],
            c.seedCost && ["New seeds", -c.seedCost * 9 * cyc]
          ],
          ["Profit", c.plotDay]
        ) + (c.focusDay ? note(`Uses ${fmtInt(c.focusDay)} focus per day.`) : "")
      ),
      fans.length ? blk("Favourite food of", note(`${fans.join(", ")}. Counts double as feed.`)) : "",
      blk(s.name, cityTable(s.id)),
      blk("Seeds", cityTable(s.seed))
    ].join("")
  );
}

function openAnimal(k) {
  const a = LIVE.find((x) => x.k === k);
  const r = livestock(a, "best");
  const sure = Math.floor(r.off + 1e-9);
  const extra = r.off - sure;
  const uses = [["sell", "Sell grown", a.g], ["butcher", `Butcher, ${fmt(r.meatEach)} meat`, a.meat], ...(a.prod ? [["prod", `${a.prodName} daily`, a.prod]] : [])];
  const one = uniform(7, 11);
  const nine = nfold(one, 9);
  const amount = (v) => fmtInt(v * (S.premium ? 2 : 1));
  openDr(
    [
      drHead(a.g, a.short, `T${a.t}, pasture, grows in ${r.growH} h${r.feed ? `, eats ${r.feed.name}` : ""}`),
      kpis([profit("Profit per day", r.value), ["Best use", planName(a, r.best)], ["Babies back", pct(r.off)]]),
      blk(
        "What to do with them",
        `<div class="list">${uses.map(([u, name, img]) => row(img, name, u === r.best ? '<span class="best">Best today</span>' : "", r.r[u] != null ? `<span class="v ${tone(r.r[u])}">${fmt(r.r[u], true)}</span>` : '<span class="dim">–</span>')).join("")}</div>`,
        "profit per day"
      ),
      blk(
        "Baby back",
        twoBacks(a.off, a.off + a.bo, "Nurtured", "baby", "babies") +
          (extra > 1e-9
            ? label("Babies back from 9 animals", hist(binom(9, extra), (v) => 9 * sure + v)) + note(sure ? `You always get 9 back, plus ${fmt(9 * extra)} extra on average.` : `On average ${fmt(9 * r.off)} of 9 come back, buy ${fmt(9 * (1 - r.off))} new.`)
            : "")
      ),
      a.prod
        ? blk(
            `${a.prodName}, one adult a day`,
            hist(one, amount) + label("9 adults a day", hist(nine, amount)) + note(`8 of 10 days give ${amount(quant(nine, 0.1))} to ${amount(quant(nine, 0.9))}. Adults must be fed to produce.`),
            S.premium ? "Premium doubles it" : ""
          )
        : "",
      blk(
        "Food",
        facts([
          ["To grow one up", `18 plants or 9 ${a.fav ? nm(a.fav) : "favourite"}`],
          ...(r.feed ? [["Cheapest today", `${r.feed.name}, ${fmt(r.feed.price)}`]] : []),
          ["9 animals per day", `${fmtInt(r.plantUnitsDay)} plants`],
          ["Favourite food", a.fav ? nm(a.fav) : "–"]
        ])
      ),
      blk("Baby", cityTable(a.id)),
      blk("Grown", cityTable(a.g)),
      blk("Meat", cityTable(a.meat)),
      a.prod ? blk(a.prodName, cityTable(a.prod)) : ""
    ].join("")
  );
}

const CAT_NAME = { seed: "Seed", animal: "Animal", mount: "Mount", journal: "Journal", crop: "Farm goods", mat: "Material" };
const ODD = '<div class="warnbox"><span class="ms">warning</span>Few or odd offers on the market. Check the price in game.</div>';

export function openItem(id) {
  const m = mk(id);
  const npc = npcPrice(id);
  const buy = buyP(id);
  const tax = taxRate();
  const seed = SEEDS.find((s) => s.seed === id || s.id === id);
  const live = LIVE.find((a) => [a.id, a.g, a.prod, a.meat].includes(id));
  const mount = PETS.find((a) => a.id === id || a.g === id || MOUNTS.some((x) => x.a === a.g && x.id === id));
  const flip = m.low && m.best ? m.best.p * (1 - tax) - m.low.p : null;
  const links = [
    seed && link8(`${seed.name}: harvest and seed chances`, "", `openPlant('${seed.k}')`),
    live && link8(`${live.short}: babies, uses, food`, "", `openAnimal('${live.k}')`),
    mount && link8(`${nm(mount.id)}: raise and sell`, "", `openPet('${mount.id}')`)
  ].filter(Boolean);
  openDr(
    [
      drHead(id, nm(id), `${CAT_NAME[priceCat(id)]}, ${m.n} market${m.n === 1 ? "" : "s"}${npc != null ? " and NPC" : ""}`),
      kpis([
        ["Cheapest to buy", buy.p != null ? `${fmt(buy.p)} <i class="src ${buy.src}">${buy.city ?? "NPC"}</i>` : "–"],
        ["Sell order, after tax", m.low ? fmt(m.low.p * (1 - tax - SETUP_FEE)) : "–"],
        ["Sell now, after tax", m.best ? fmt(m.best.p * (1 - tax)) : "–"]
      ]),
      thin(m) ? ODD : "",
      flip != null
        ? blk(
            "Quick check",
            facts([
              ["Cheapest offer", `${fmt(m.low.p)}, ${m.low.city}`],
              ["Highest buy order", `${fmt(m.best.p)}, ${m.best.city}`],
              ["Buy cheapest, sell instantly", `<span class="${tone(flip)}">${fmt(flip, true)}</span> each`],
              ["Cities with offers", m.n]
            ])
          )
        : "",
      blk("By city", cityTable(id), `Tax ${Math.round(tax * 100)} %${S.premium ? " (premium)" : ""} + 2.5 % order fee`),
      links.length ? blk("More", `<div class="pls">${links.join("")}</div>`) : "",
      alertBlk(id)
    ].join("")
  );
}

function openPet(id) {
  const a = PETS.find((x) => x.id === id);
  const r = pet(a);
  const dry = pet(a, false);
  const wet = pet(a, true);
  const out = r.way === "mount" ? r.mount.id : a.g;
  const saddle = r.mount || bestSaddle(a);
  const sure = Math.floor(r.off + 1e-9);
  const extra = r.off - sure;
  const perFocus = wet.focus && wet.each != null && dry.each != null ? (wet.each - dry.each) / wet.focus : 0;
  const key = petKey(a);
  const spec = { RARE: "rare animal", HORSE: "horse", OX: "ox" }[key];
  openDr(
    [
      drHead(out, nm(a.id), `T${a.t}, ${a.b === "kennel" ? "kennel, 4 per building" : "pasture, 9 per building"}, grows in ${growText(r.growH)}, ${a.npc ? "NPC or market" : "market only"}`),
      kpis([profit("Profit per day", r.day), profit("Per animal", r.each), ["Focus per animal", S.water ? fmtInt(r.focus) : "off"]]),
      thinPet(a, r) ? ODD : "",
      blk(
        "Focus",
        facts([
          ["Nurture while it grows", `${a.cy}× ${fmtInt(r.fEach)}`],
          ["Focus per animal", fmtInt(a.cy * r.fEach)],
          ["Silver per focus", perFocus > 0 ? fmtInt(perFocus) : "–"]
        ]) + note(`With your ${spec} spec (${specs().n[key] || 0}) and Animal Breeder (${specs().breed}). ${inf("Each nurture raises the chance for a baby back.")} <button class="tl8" data-click="openSpecs()">Change specs</button>`),
        S.water ? "focus on" : "focus off"
      ),
      saddle ? saddleBlk(saddle, r.way) : "",
      blk(
        "Baby back",
        twoBacks(a.off, a.off + a.bo * a.cy, `Nurtured ${a.cy}×`, "baby", "babies") +
          (extra > 1e-9
            ? label(`Babies back from ${r.slots} animals`, hist(binom(r.slots, extra), (v) => r.slots * sure + v)) + note(sure ? `You always get ${r.slots} back.` : `Chance for at least one baby: ${pct(1 - (1 - extra) ** r.slots)}.`)
            : "")
      ),
      blk(
        "Grow it",
        facts([
          ["Food to grow up", a.fc === "mount" ? "Grown horses or oxen" : r.foodItem ? `${fmtInt(r.nut / r.foodItem.nut)} ${r.foodItem.name}` : "–"],
          ["Food cost", r.food != null ? fmt(r.food) : "–"],
          ["Sell grown", fmt(sellP(a.g).g)],
          ["Sell saddled", r.mount ? fmt(r.mount.sell) : "–"]
        ])
      ),
      blk("Baby", cityTable(a.id)),
      blk("Grown", cityTable(a.g)),
      saddle ? blk("Saddled", cityTable(saddle.id)) : ""
    ].join("")
  );
}

function saddleBlk(m, way) {
  const plain = m.cost;
  const focused = saddleCost(m, true).cost;
  const mats = m.mats.map(([id, n]) => {
    const { p } = buyP(id);
    return `<div class="click" data-click="openItem('${id}')"><img src="${icon(id, 64)}" alt=""><b>${n}×</b><span>${nm(id)}</span><em>${p != null ? `${fmt(p)} each` : "no offers"}</em></div>`;
  });
  return blk(
    `Saddle, ${nm(m.id)}`,
    `<div class="matg">${mats.join("")}<div><img src="${icon(m.id, 64)}" alt=""><b>${fmt(plain)}</b><span>Saddle cost</span><em>in a city</em></div></div>${facts([
      ["Materials", fmt(m.raw)],
      ["Come back in a city", `15 %, ${fmt(m.raw + m.fee - plain)}`],
      ["Station fee", `${fmt(m.fee)} at ${fmtInt(STATION_FEE)} per 100 nutrition`],
      ["Crafting focus", fmtInt(m.f)],
      ["With focus the saddle costs", fmt(focused)],
      ["Focus saves", `${fmt(plain - focused)}, ${fmtInt((plain - focused) / m.f)} silver per focus`],
      ["Sells saddled", m.sell != null ? fmt(m.sell) : "–"]
    ])}${note("No spec lowers the saddling focus. The animal and faction tokens never come back, only leather, cloth, planks and bars.")}`,
    way === "mount" ? "best: saddle" : "best: sell grown"
  );
}

// ---- laborers

const WORK = { gather: "Gatherer, raw resources", craft: "Crafter, refined materials", merc: "Gives silver" };

function openLab(k, tier) {
  const l = LAB.find((x) => x.k === k);
  const rows = [2, 3, 4, 5, 6, 7, 8].flatMap((J) => {
    const r = labor(l, J);
    return r ? [{ J, r }] : [];
  });
  if (!rows.length) return openDr(drHead(`T4_JOURNAL_${k}_FULL`, l.name, WORK[l.kind]) + note("No prices for this laborer's goods today."));
  const best = rows.reduce((a, b) => ((b.r.profitFill ?? -Infinity) > (a.r.profitFill ?? -Infinity) ? b : a));
  const { J, r } = rows.find((x) => x.J === tier) ?? best;
  const yld = labYield(l.kind, J);
  const journal = (t, state) => `T${t}_JOURNAL_${k}_${state}`;
  const money = (v) => `<td class="${tone(v)}">${v != null ? fmt(v, true) : "–"}</td>`;
  openDr(
    [
      drHead(journal(J, "FULL"), l.name, `${WORK[l.kind]}, one journal a day per laborer, ${Math.round(yld * 100)} % yield`),
      `<div class="tiers">${rows.map((x) => `<button class="${x.J === J ? "on" : ""}" data-click="openLab('${k}',${x.J})">T${x.J}</button>`).join("")}</div>`,
      kpis([profit("Profit, fill yourself", r.profitFill), profit("Profit, buy full", r.profitFull), ["Empty journal", r.empty != null ? fmt(r.empty) : "–"]]),
      note("The laborer gives the journal back empty, so you buy it only once. Bought full, the empty one is sold."),
      blk(
        `What one T${J} journal gives back ${inf("Random every time: the number of items is fixed, but each item is rolled, which material and whether it is enchanted. The bars show 2,000 journals at today's prices.")}`,
        returnsHTML(l, J, yld),
        l.kind === "merc" ? "" : "random"
      ),
      blk(
        "Every tier, average",
        `<div class="box"><table class="ct"><thead><tr><th>Tier</th><th>Back, average</th><th>Empty journal</th><th>Profit, fill</th><th>Profit, buy full</th></tr></thead><tbody>${rows
          .map(({ J: t, r: x }) => `<tr class="clk" data-click="openLab('${k}',${t})"><td><span class="tj"><img src="${icon(journal(t, "FULL"), 32)}" alt=""><b>T${t}</b></span></td><td>${fmt(x.val)}</td><td>${fmt(x.empty)}</td>${money(x.profitFill)}${money(x.profitFull)}</tr>`)
          .join("")}</tbody></table></div>`
      ),
      blk(`Empty T${J} journal`, cityTable(journal(J, "EMPTY"))),
      blk(`Full T${J} journal`, cityTable(journal(J, "FULL")))
    ].join("")
  );
}

/** The range of what a journal brings, and the odds of every item in it. */
function returnsHTML(l, J, yld) {
  const d = jDist(l, J, yld);
  if (d.fixed) return `<div class="ans"><b class="pos">${fmt(d.mean)}</b><span>silver per journal, always the same</span></div>`;
  const enchanted = J >= 4 && l.res !== "ROCK";
  const byItem = d.rolls.reduce((m, r) => m.set(r.base, [...(m.get(r.base) ?? []), r]), new Map());
  const odds = [...byItem].map(([base, rolls]) => {
    const all = rolls.reduce((a, r) => a + r.p, 0);
    const cells = rolls.map((r) => `<span title="${nm(base)}${r.e ? ` .${r.e}` : ""}"><img src="${icon(marketId(base, r.e), 48)}" alt=""><em>${r.e ? `.${r.e}` : "normal"}</em><b>${finePct(r.p / all)}</b><small>${fmt(encPrice(base, r.e))}</small></span>`);
    return `<div class="od-m"><b>${nm(base)}</b><span>${pct(all)} chance per item</span></div><div class="od-r">${cells.join("")}</div>`;
  });
  return `<div class="ans"><b class="pos">${fmt(d.lo)} to ${fmt(d.hi)}</b><span>per journal, average ${fmt(d.mean)}</span></div>${bars(d)}${note(
    `${l.kind === "craft" ? "Refined materials: bars, planks, cloth or leather, ready to craft with." : "Raw resources, the same thing you would gather yourself."} About ${fmt(d.n)} items per journal.${enchanted ? ` ${pct(d.pE)} of journals hold at least one enchanted item.` : ""}`
  )}<div class="odds">${odds.join("")}</div>`;
}
const finePct = (p) => `${+(p * 100).toFixed(p >= 0.001 ? 1 : 2)} %`;

const BARS = 30;
/** 2,000 journals as bars, the middle 80 % marked. */
function bars({ sorted, lo, hi }) {
  const from = sorted[0];
  const to = sorted[Math.floor(sorted.length * 0.995)];
  if (to - from <= 1) return "";
  const step = (to - from) / BARS;
  const n = Array(BARS).fill(0);
  for (const v of sorted) n[Math.max(0, Math.min(BARS - 1, Math.floor((v - from) / step)))]++;
  const top = Math.max(...n);
  const bar = (c, i) => {
    const v = from + (i + 0.5) * step;
    return `<i class="${v >= lo && v <= hi ? "in" : ""}" style="height:${Math.max(3, (c / top) * 100)}%"></i>`;
  };
  return `<div class="dbars">${n.map(bar).join("")}</div><div class="dax"><span>${fmt(from)}</span><span>8 of 10 journals</span><span>${fmt(to)}</span></div>`;
}

// ---- farming specs

function openSpecs() {
  const sp = specs();
  const open = $("#drawer.show .spc8");
  const top = open ? $("#drawer").scrollTop : 0;
  const line = (g, k, value, name, img, sub) =>
    `<label class="ln sp8">${img ? `<img src="${icon(img, 64)}" alt="">` : "<span></span>"}<span class="tx"><b>${name}</b><small>${sub}</small></span><input type="number" min="0" max="100" step="10" value="${value}" data-change="setSpec('${g}',${k ? `'${k}'` : "null"},this.value)"></label>`;
  const groups = Object.entries(specNodes()).map(
    ([g, node]) =>
      `<div><div class="sec"><span>${node.n}</span></div><div class="lst">${line(g, null, sp[g], `${node.n} level`, "", "Counts for every item below")}${node.items.map(([k, name, img]) => line(g, k, sp.n[k] || 0, name, img, `${fmtInt(focusFor(g, k))} focus`)).join("")}</div></div>`
  );
  openDr(
    `<div class="dr-h spc8"><div><div class="t">Your specs</div><div class="s">Higher levels cost less focus.</div></div><button class="x" data-click="closeDr()" title="Close"><span class="ms">close</span></button></div><div><div class="sec"><span>Set all to</span></div><div class="seg fill">${[0, 50, 100].map((v) => `<button data-click="specAll(${v})">${v}</button>`).join("")}</div></div>${groups.join("")}`
  );
  $("#drawer").scrollTop = top;
}
function changeSpecs(change) {
  change(specs());
  renderAll();
  openSpecs();
}

register({
  openPlant,
  openAnimal,
  openItem,
  openPet,
  openLab,
  openSpecs,
  setSpec: (g, k, value) =>
    changeSpecs((sp) => {
      const level = Math.max(0, Math.min(100, Math.round(+value || 0)));
      if (k) sp.n[k] = level;
      else sp[g] = level;
    }),
  specAll: (level) =>
    changeSpecs((sp) => {
      sp.crop = sp.herb = sp.breed = level;
      for (const k of Object.keys(sp.n)) sp.n[k] = level;
    })
});
