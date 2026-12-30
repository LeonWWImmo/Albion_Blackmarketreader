// Building blocks of the page: rows, facts, boxes, the drawer, popovers, toasts.
import { quant } from "../core/calc.js";
import { esc, fmt, fmtInt, icon, nm, pct, pn } from "../core/format.js";
import { npcPrice } from "../core/data.js";
import { buyP, cityRows, mk, sellP, thin } from "../core/market.js";
import { S, ui } from "../core/state.js";

/** The first match inside the Islands page (or its part of the site's header), or null. */
export const $ = (selector) => ui.root?.querySelector(selector) ?? ui.bar?.querySelector(selector) ?? null;
export const $$ = (selector) => [...(ui.root?.querySelectorAll(selector) ?? []), ...(ui.bar?.querySelectorAll(selector) ?? [])];

const timers = new Set();
/** setTimeout that ends with the page. */
export function later(fn, ms) {
  const id = setTimeout(() => {
    timers.delete(id);
    fn();
  }, ms);
  timers.add(id);
  return id;
}
export function stopTimers() {
  timers.forEach(clearTimeout);
  timers.clear();
}
export const nap = (ms) => new Promise((done) => later(done, ms));

/** The element with this id inside the page, made on first use. */
export function layer(id, className, parent = ui.root) {
  let el = $(`#${id}`);
  if (!el) {
    el = document.createElement("div");
    el.id = id;
    el.className = className;
    parent.appendChild(el);
  }
  return el;
}

/**
 * Lets the numbers in `root` run from where they were to where they are ([data-n], [data-as="short"] as 1.2M).
 * `were` remembers them by their data-key; `wait`: ms until they start.
 */
export function runNumbers(root, were, wait = 0) {
  const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
  for (const el of root.querySelectorAll("[data-n]")) {
    const { n, key, as } = el.dataset;
    const to = +n;
    const from = were.get(key) ?? 0;
    const say = as === "short" ? fmt : fmtInt;
    were.set(key, to);
    if (calm || from === to) continue;
    const start = performance.now() + wait;
    const long = 1100;
    const step = (now) => {
      if (!el.isConnected) return;
      const k = Math.min(1, Math.max(0, (now - start) / long));
      el.textContent = say(from + (to - from) * (1 - (1 - k) ** 4));
      if (k < 1) requestAnimationFrame(step);
    };
    el.textContent = say(from);
    requestAnimationFrame(step);
  }
}

// ---- rows and boxes

export const row = (img, name, sub, right, click = `openItem('${img}')`) =>
  `<div class="row ${click ? "click" : ""}"${click ? ` data-click="${click}"` : ""}><img src="${icon(img, 64)}" loading="lazy" alt=""><div class="rn"><b>${name}</b>${sub ? `<small>${sub}</small>` : ""}</div>${right}</div>`;

export const line8 = (img, name, sub, right, click) =>
  `<button class="ln" data-click="${click}"><img src="${icon(img, 64)}" alt=""><span class="tx"><b>${name}</b>${sub ? `<small>${sub}</small>` : ""}</span>${right}</button>`;

export const link8 = (name, right, click) => `<button class="lk8" data-click="${click}"><span>${name}</span><em>${right || ""}</em><span class="ms">chevron_right</span></button>`;

export const td8 = (img, name, sub, star) =>
  `<div class="it"><img src="${icon(img, 64)}" loading="lazy" alt=""><div><b>${name}</b>${star ? ' <span class="star" title="+10 % on this island">★</span>' : ""}<small>${sub}</small></div></div>`;

export const swRow = (on, title, sub, click) =>
  `<button class="tg8" data-click="${click}"><span><b>${title}</b>${sub ? `<small>${sub}</small>` : ""}</span><span class="sw ${on ? "on" : ""}"></span></button>`;

/** A small "i" with an explanation. */
export const inf = (text) => `<span class="inf" tabindex="0" data-tip="${esc(text)}">i</span>`;

/** The title of a section, with an explanation on the name and something on the right. */
export const secI = (name, tip, aside) =>
  `<div class="sec">${tip ? `<span class="tp" data-tip="${esc(tip)}" tabindex="0">${name}</span>` : `<span>${name}</span>`}${aside ? `<span>${aside}</span>` : ""}</div>`;

export const spotHead = (title, sub, img) =>
  `<div class="hd8"><button class="ib" data-click="goBack()" title="Back"><span class="ms">arrow_back</span></button>${img ? `<img src="${icon(img, 96)}" alt="">` : ""}<div><b>${title}</b><small>${sub || ""}</small></div></div>`;

/** What buying an item costs and where from. */
export function buyCell(id) {
  const b = buyP(id);
  return b.p == null ? '<span class="px"><i>–</i></span>' : `<span class="px"><b>${fmt(b.p)}</b><i>${b.src === "npc" ? "NPC" : "Market"}</i></span>`;
}
export function sellCell(id) {
  const s = sellP(id);
  if (s.p == null) return '<span class="px"><i>No buyers</i></span>';
  const odd = thin(mk(id));
  return `<span class="px" title="${odd ? "Few or odd offers. Check in game." : s.city ?? "What it sold for lately"}"><b class="${odd ? "wrn" : ""}">${fmt(s.g)}</b></span>`;
}

/** Buttons to pick from, best first; `fn` is the action up to its last argument: "setK(3,". */
export function opts8(list, cur, fn) {
  const sorted = [...list].sort((a, b) => !!a.thin - !!b.thin || b.v - a.v);
  return `<div class="op8">${sorted
    .map(
      (o) =>
        `<button class="${o.k === cur ? "on" : ""}" data-click="${fn}'${o.k}')" title="${esc(nm(o.img))}${o.thin ? ", few offers, check in game" : ""}"><img src="${icon(o.img, 64)}" alt=""><span><b>${o.label}</b><small class="${o.thin ? "wrn" : pn(o.v)}">${o.v > -1e14 ? fmt(o.v, true) : "–"}</small></span></button>`
    )
    .join("")}</div>`;
}

// ---- chances

/** Bars for a distribution: how likely each amount is, the middle 80 % marked. */
export function hist(d, label = (v) => v) {
  const vals = d.map((p, i) => [i, p]).filter(([, p]) => p > 2e-4);
  const top = Math.max(...vals.map(([, p]) => p));
  const lo = quant(d, 0.1);
  const up = quant(d, 0.9);
  const few = vals.length <= 12;
  const bars = vals.map(([v, p]) => {
    const h = Math.max(2, (p / top) * 100);
    return `<div class="hb ${v >= lo && v <= up ? "in" : ""}" title="${label(v)}: ${pct(p)}"><div class="hc"><i style="height:${h}%"></i>${few ? `<em style="bottom:calc(${h}% + 3px)">${pct(p)}</em>` : ""}</div>${few ? `<span>${label(v)}</span>` : ""}</div>`;
  });
  return `<div class="hist ${few ? "few" : ""}">${bars.join("")}</div>${few ? "" : `<div class="hax"><span>${label(vals[0][0])}</span><span>${label(vals.at(-1)[0])}</span></div>`}`;
}

/** The two outcomes of a seed or baby back rate, for stack(). */
export function backParts(back, unit, units) {
  const n = Math.floor(back + 1e-9);
  const more = back - n;
  const word = (k) => `${k} ${k === 1 ? unit : units}`;
  return [
    { l: n ? word(n) : "none", p: 1 - more, c: n ? "rgba(255,255,255,.34)" : "var(--s3)" },
    { l: word(n + 1), p: more, c: "var(--accent)" }
  ].filter((x) => x.p > 1e-9);
}

export const stack = (parts) =>
  `<div class="stk">${parts.map((x) => `<i style="flex:${x.p};background:${x.c}" title="${x.l}: ${pct(x.p)}"></i>`).join("")}</div><div class="stkl">${parts.map((x) => `<span><b style="background:${x.c}"></b>${x.l}<em>${pct(x.p)}</em></span>`).join("")}</div>`;

export const kpis = (arr) =>
  `<div class="stats">${arr.map(([l, v, c]) => `<div><span>${l}</span><b class="${c || ""}">${v}</b></div>`).join("")}</div>`;

export const facts = (arr) => `<div class="facts">${arr.map(([l, v]) => `<div><span>${l}</span><b>${v}</b></div>`).join("")}</div>`;

export const blk = (title, body, aside = "") =>
  `<section class="blk"><div class="sec"><span>${title}</span><span>${aside}</span></div>${body}</section>`;

export const ledger = (lines, total) =>
  `<div class="ledger">${lines
    .filter(Boolean)
    .map(([l, v]) => `<div><span>${l}</span><b class="${v >= 0 ? "" : "neg"}">${fmt(v, true)}</b></div>`)
    .join("")}<div class="tot"><span>${total[0]}</span><b class="${total[1] >= 0 ? "pos" : "neg"}">${fmt(total[1], true)}</b></div></div>`;

export const drHead = (img, title, sub) =>
  `<div class="dr-h"><img src="${icon(img, 96)}" alt=""><div><div class="t">${title}</div><div class="s">${sub}</div></div><button class="x" data-click="closeDr()" title="Close"><span class="ms">close</span></button></div>`;

/** Where an item is sold and wanted today, cheapest first. */
export function cityTable(id) {
  const npc = npcPrice(id);
  const m = mk(id);
  const byNpc = buyP(id).src === "npc";
  const rows = cityRows(id).sort((a, b) => (a[1] || 9e15) - (b[1] || 9e15));
  if (!rows.length && npc == null) return `<div class="note">Nobody sells or buys it today.</div>`;
  const cell = (v, hit) => `<td class="${hit ? "pos" : ""}">${v ? fmtInt(v) : '<span class="dim">–</span>'}</td>`;
  return `<div class="box"><table class="ct"><thead><tr><th>Where</th><th>Sell orders from</th><th>Buy orders up to</th></tr></thead><tbody>${
    npc != null ? `<tr><td><span class="src npc">NPC</span>Farming Merchant</td>${cell(npc, byNpc)}<td class="dim">–</td></tr>` : ""
  }${rows.map(([city, sell, buy]) => `<tr><td>${city}</td>${cell(sell, m.low?.city === city && !byNpc)}${cell(buy, m.best?.city === city)}</tr>`).join("")}</tbody></table></div>`;
}

/** A closed box with details; open or closed is remembered for all of them. */
export function more(label, html) {
  return `<details class="more"${S.detail ? " open" : ""} data-toggle="setDetail(this.open)"><summary>${label}<span class="ms">expand_more</span></summary><div class="more-b">${html}</div></details>`;
}

// ---- drawer, menus, messages

export function openDr(html) {
  $("#drB").innerHTML = html;
  $("#drawer").classList.add("show");
  $("#scrim").classList.add("show");
  $("#drawer").scrollTop = 0;
}

export function closeDr() {
  $("#drawer")?.classList.remove("show");
  $("#scrim")?.classList.remove("show");
  ui.view?.chestLid(-1);
}

/** Opens a small menu under a button (above it where there is no room), or closes it when it was that button's. */
export function pop8(btn, html, w = 220) {
  const p = layer("pop8", "pop");
  const own = p.classList.contains("show") && pop8.of === btn.className;
  p.classList.toggle("show", !own);
  if (own) return;
  pop8.of = btn.className;
  p.innerHTML = html;
  p.style.width = `${w}px`;
  const r = btn.getBoundingClientRect();
  p.style.left = `${Math.max(8, Math.min(innerWidth - w - 8, r.left))}px`;
  const h = p.offsetHeight;
  p.style.top = `${r.bottom + 6 + h > innerHeight - 8 ? Math.max(8, r.top - 8 - h) : r.bottom + 6}px`;
}
export const closePop = () => $("#pop8")?.classList.remove("show");

export function toast(html, ms = 3000) {
  const el = layer("toast8", "toast8");
  el.innerHTML = html;
  el.classList.add("show");
  clearTimeout(toast.t);
  toast.t = later(() => el.classList.remove("show"), ms);
}

/** Copies a text and says so on the button. */
export async function copyTxt(text, btn) {
  const old = btn.textContent;
  try {
    await navigator.clipboard.writeText(text);
    btn.textContent = "Copied";
  } catch {
    btn.textContent = "Copy failed";
  }
  later(() => (btn.textContent = old), 1600);
}
