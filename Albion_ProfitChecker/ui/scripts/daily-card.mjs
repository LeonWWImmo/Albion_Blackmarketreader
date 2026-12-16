// The pictures of the Discord daily update (scripts/discord-daily.mjs): three HTML pages, each
// screenshotted by Playwright and attached as its own full-width picture, so the text stays
// readable on a phone. 1: date, crafting bonus, event this week; 2: top Black Market crafts;
// 3: gold price with its 30-day chart. Plain HTML and CSS, no script; numbers as on the site.
const W = 1000;
const ITEM = (id) => `https://render.albiononline.com/v1/item/${encodeURIComponent(id)}.png?size=217`;
const TIER = { 4: "#4f7fd6", 5: "#d0473f", 6: "#e07b2a", 7: "#e3c33c", 8: "#e8e8e8" };
const ENCH = { 1: "#45c46b", 2: "#4aa3e8", 3: "#a067e6", 4: "#e8c35a" };
const VERDICTS = { cheap: ["Good time to buy", "#5fd27f"], fair: ["Fair price", "#e3c33c"], expensive: ["Good time to sell", "#f0605a"] };

export const silver = (n) => Math.round(n).toLocaleString("de-DE");
export const compact = (n) => (Math.abs(n) >= 1e6 ? `${(n / 1e6).toFixed(1)}M` : Math.abs(n) >= 1e3 ? `${(n / 1e3).toFixed(1)}k` : String(Math.round(n)));
const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
const day = (ms) => new Date(ms).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });
const clock = (ms) => new Date(ms).toISOString().slice(11, 16);

const FONTS = '<link href="https://fonts.googleapis.com/css2?family=Barlow+Condensed:wght@600;700;800&family=Barlow:wght@500;600;700&display=swap" rel="stylesheet">';
const BASE = `*{box-sizing:border-box;margin:0;padding:0}
html,body{width:${W}px;background:#0e1116;color:#e7eaef;font-family:Barlow,"Segoe UI",Arial,sans-serif;font-variant-numeric:tabular-nums}
.f{padding:22px 26px;background:#0e1116}
.lab{font:700 17px "Barlow Condensed",Arial,sans-serif;letter-spacing:.14em;text-transform:uppercase;color:#8a94a3}
.gold{color:#e8b04a}.up{color:#5fd27f}.down{color:#f0605a}.dim{color:#8a94a3}
.panel{background:#151a21;border:1px solid #222a35;border-radius:10px}
.cond{font-family:"Barlow Condensed",Arial,sans-serif}
.tier{display:inline-block;font:800 17px "Barlow Condensed",Arial,sans-serif;padding:1px 8px;border-radius:4px;color:#0e1116;vertical-align:3px;margin-right:8px}
.icon{background:#0b0e12;border:1px solid #222a35;border-radius:8px}`;
const page = (css, body) => `<!doctype html><html><head><meta charset="utf-8">${FONTS}<style>${BASE}${css}</style></head><body><div class="f">${body}</div></body></html>`;
const tierBadge = (tier, enchant) => (tier ? `<span class="tier" style="background:${enchant ? ENCH[enchant] : TIER[tier] ?? "#8a94a3"}">T${tier}${enchant ? `.${enchant}` : ""}</span>` : "");

/** 1: date, region, today's crafting bonus (or "not reported yet") and the event of this week. */
export function todayHtml({ now, region, bonuses, event, nextEvent }) {
  const date = new Date(now).toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" });
  const css = `
.top{display:flex;justify-content:space-between;align-items:flex-end;margin-bottom:18px}
.date{font:800 50px/1 "Barlow Condensed",Arial,sans-serif;text-transform:uppercase}
.reg{display:flex;align-items:center;gap:10px;font:700 20px "Barlow Condensed",Arial,sans-serif;letter-spacing:.12em;text-transform:uppercase}
.reg i{width:12px;height:12px;border-radius:3px;background:${region.color}}
.row{display:grid;grid-template-columns:${bonuses?.length ? `repeat(${bonuses.length},1fr) 1.25fr` : "1fr 1.25fr"};gap:14px}
.b{padding:16px;display:flex;gap:16px;align-items:center;border-top:3px solid #e8b04a}
.b img{width:96px;height:96px;flex:none}
.b .lab{white-space:nowrap;letter-spacing:.08em}
.pct{font:800 54px/1 "Barlow Condensed",Arial,sans-serif;color:#e8b04a}
.bn{font:700 25px/1.1 "Barlow Condensed",Arial,sans-serif;text-transform:uppercase;margin-top:4px}
.e{padding:16px 18px;border-top:3px solid #8a94a3;display:flex;flex-direction:column}
.et{font:800 30px/1.05 "Barlow Condensed",Arial,sans-serif;text-transform:uppercase;margin:6px 0}
.ed{font:600 19px/1.3 Barlow,Arial,sans-serif;color:#c4cbd5}
.ee{font:700 17px Barlow,Arial,sans-serif;color:#8a94a3;margin-top:auto;padding-top:10px}
.nx{margin-top:10px;padding-top:10px;border-top:1px solid #222a35;font:600 17px Barlow,Arial,sans-serif;color:#8a94a3}.nx b{color:#c4cbd5}`;
  const bonusTiles = bonuses?.length
    ? bonuses
        .map((b) => `<div class="panel b">${b.item ? `<img class="icon" src="${ITEM(b.item)}">` : ""}<div><div class="lab">Crafting bonus</div><div class="pct">+${b.percent}%</div><div class="bn">${esc(b.label)}</div></div></div>`)
        .join("")
    : `<div class="panel b"><div><div class="lab">Crafting bonus</div><div class="bn" style="margin-top:8px">Not reported yet</div><div class="ed" style="margin-top:6px">Check the dashboard later today.</div></div></div>`;
  const eventTile = event
    ? `<div class="panel e"><div class="lab">Event this week</div><div class="et">${esc(event.title)}</div>${event.description ? `<div class="ed">${esc(event.description)}</div>` : ""}<div class="ee">Ends ${day(Date.parse(event.end))} · ${clock(Date.parse(event.end))} UTC</div>${
        nextEvent ? `<div class="nx">Up next: <b>${esc(nextEvent.title)}</b> · from ${day(Date.parse(nextEvent.start))}</div>` : ""
      }</div>`
    : `<div class="panel e"><div class="lab">Event this week</div><div class="et dim">No event right now</div>${nextEvent ? `<div class="nx">Up next: <b>${esc(nextEvent.title)}</b> · from ${day(Date.parse(nextEvent.start))}</div>` : ""}</div>`;
  return page(
    css,
    `<div class="top"><div><div class="lab gold" style="margin-bottom:6px">Blackmarket Reader · Daily</div><div class="date">${date}</div></div><div class="reg"><i></i>${esc(region.short)} · ${esc(region.name)}</div></div><div class="row">${bonusTiles}${eventTile}</div>`
  );
}

/** 2: the top Black Market crafts with today's bonus. `crafts`: name, tier, enchant, item, cost, sell, profit, profitPct, sold. */
export function craftsHtml({ now, crafts, note }) {
  const css = `
.hd{display:flex;justify-content:space-between;align-items:baseline;margin-bottom:12px}
.ht{font:800 30px "Barlow Condensed",Arial,sans-serif;text-transform:uppercase}
table{width:100%;border-collapse:separate;border-spacing:0 8px}
th{font:700 15px "Barlow Condensed",Arial,sans-serif;letter-spacing:.12em;text-transform:uppercase;color:#8a94a3;text-align:right;padding:0 14px}
th:nth-child(2){text-align:left}
td{background:#151a21;border-top:1px solid #222a35;border-bottom:1px solid #222a35;padding:10px 14px;text-align:right;font:700 22px Barlow,Arial,sans-serif;white-space:nowrap}
td:first-child{border-left:1px solid #222a35;border-radius:10px 0 0 10px;text-align:center;font:800 30px "Barlow Condensed",Arial,sans-serif;color:#8a94a3;width:52px}
td:last-child{border-right:1px solid #222a35;border-radius:0 10px 10px 0}
tr.first td:first-child{color:#e8b04a}
td.item{text-align:left;display:flex;align-items:center;gap:14px}
td.item img{width:64px;height:64px;flex:none}
.nm{font:800 27px/1.1 "Barlow Condensed",Arial,sans-serif;text-transform:uppercase;white-space:normal}
.pr{font:800 26px Barlow,Arial,sans-serif;color:#5fd27f}
.bar{height:6px;background:#1e2a22;border-radius:3px;margin-top:6px;width:120px;margin-left:auto}.bar i{display:block;height:6px;border-radius:3px;background:#5fd27f}
.ft{font:600 16px Barlow,Arial,sans-serif;color:#8a94a3;margin-top:4px}`;
  const max = Math.max(100, ...crafts.map((c) => c.profitPct));
  const rows = crafts
    .map(
      (c, i) =>
        `<tr class="${i ? "" : "first"}"><td>${i + 1}</td><td class="item"><img class="icon" src="${ITEM(c.item)}"><div class="nm">${tierBadge(c.tier, c.enchant)}${esc(c.name)}</div></td><td class="dim">${compact(c.cost)}</td><td>${compact(c.sell)}</td><td class="up">+${compact(c.profit)}</td><td><div class="pr">+${Math.round(c.profitPct)}%</div><div class="bar"><i style="width:${Math.max(2, Math.min(100, (c.profitPct / max) * 100))}%"></i></div></td><td class="dim">${Number.isFinite(c.sold) ? Math.round(c.sold) : "–"}</td></tr>`
    )
    .join("");
  return page(
    css,
    `<div class="hd"><div class="ht">Top crafts · <span class="gold">Black Market</span></div><div class="lab">with today's bonus</div></div>
<table><tr><th></th><th>Item</th><th>Cost</th><th>BM price</th><th>Profit</th><th>Margin</th><th>Sold/day</th></tr>${rows}</table>
<div class="ft">${esc(note)} · prices of ${clock(now)} UTC</div>`
  );
}

/** 3: today's gold price, 24 h change, verdict and the 30-day line with its low, high and average. */
export function goldHtml({ region, gold }) {
  const pts = gold.points;
  const cw = 600, ch = 190, pad = 6;
  const lo = gold.low, hi = gold.high;
  const span = hi - lo || 1;
  const x = (i) => pad + (i / Math.max(1, pts.length - 1)) * (cw - pad * 2);
  const y = (v) => pad + (1 - (v - lo) / span) * (ch - pad * 2);
  const line = pts.map((p, i) => `${x(i).toFixed(1)},${y(p).toFixed(1)}`).join(" ");
  const avgY = y(gold.avg).toFixed(1);
  const svg = `<svg width="${cw}" height="${ch}" viewBox="0 0 ${cw} ${ch}" xmlns="http://www.w3.org/2000/svg"><line x1="0" x2="${cw}" y1="${avgY}" y2="${avgY}" stroke="#3a4352" stroke-dasharray="4 5"/><polygon points="${x(0)},${ch} ${line} ${x(pts.length - 1)},${ch}" fill="rgba(232,176,74,.10)"/><polyline points="${line}" fill="none" stroke="#e8b04a" stroke-width="2.5" stroke-linejoin="round"/><circle cx="${x(pts.length - 1)}" cy="${y(pts[pts.length - 1])}" r="5" fill="#e8b04a" stroke="#0e1116" stroke-width="2"/></svg>`;
  const pct = gold.dayPct;
  const [verdict, color] = gold.isLow ? ["Gold alert: 30-day low", "#5fd27f"] : VERDICTS[gold.verdict] ?? ["", "#8a94a3"];
  const share = Math.round(gold.percentile ?? 0);
  const detail = gold.isLow
    ? "the lowest price of the last 30 days"
    : { cheap: `cheaper than ${100 - share}% of the last 30 days`, fair: `${share}% of the last 30 days were cheaper`, expensive: `pricier than ${share}% of the last 30 days` }[gold.verdict] ?? "";
  const pos = Math.min(100, Math.max(0, gold.position ?? 50));
  const css = `
.g{display:grid;grid-template-columns:300px 1fr;gap:22px;align-items:stretch}
.p{font:800 66px/1 "Barlow Condensed",Arial,sans-serif;margin:6px 0 4px}.p small{font:700 22px "Barlow Condensed",Arial,sans-serif;color:#8a94a3;margin-left:6px;letter-spacing:.06em}
.chg{font:700 21px Barlow,Arial,sans-serif}
.v{margin-top:16px;padding:12px 14px;border-radius:8px;background:#151a21;border:1px solid #222a35;border-left:4px solid ${color}}
.v b{font:800 24px "Barlow Condensed",Arial,sans-serif;text-transform:uppercase;color:${color};display:block}.v span{font:600 17px Barlow,Arial,sans-serif;color:#c4cbd5}
.c{padding:14px 16px 12px}
.rng{display:flex;justify-content:space-between;font:700 17px Barlow,Arial,sans-serif;color:#8a94a3;margin-top:6px}
.meter{position:relative;height:8px;border-radius:4px;background:linear-gradient(90deg,#5fd27f,#e3c33c 50%,#f0605a);margin-top:10px}
.meter i{position:absolute;top:-5px;left:calc(${pos}% - 3px);width:6px;height:18px;border-radius:3px;background:#fff;border:2px solid #0e1116}`;
  const change = Number.isFinite(pct) ? `<div class="chg ${pct < 0 ? "down" : "up"}">${pct < 0 ? "▼" : "▲"} ${pct >= 0 ? "+" : "−"}${Math.abs(pct).toFixed(2)}% <span class="dim">in 24 h</span></div>` : "";
  return page(
    css,
    `<div class="g"><div><div class="lab">Gold price · ${esc(region.short)}</div><div class="p">${silver(gold.price)}<small>SILVER</small></div>${change}
${verdict ? `<div class="v"><b>${verdict}</b><span>${detail}</span></div>` : ""}</div>
<div class="panel c"><div style="display:flex;justify-content:space-between"><span class="lab">Last 30 days</span><span class="lab">avg ${silver(gold.avg)}</span></div>${svg}
<div class="meter"><i></i></div><div class="rng"><span>Low ${silver(lo)}</span><span>High ${silver(hi)}</span></div></div></div>`
  );
}

/**
 * Screenshots each page into a PNG buffer (2x for sharp text). `pages`: { name: html }. Waits for
 * the item pictures and fonts, each with a time limit, so a slow picture server cannot hang the job.
 */
export async function renderPictures(pages) {
  const { chromium } = await import("playwright");
  const browser = await chromium.launch();
  try {
    const out = {};
    for (const [name, html] of Object.entries(pages)) {
      const tab = await browser.newPage({ viewport: { width: W, height: 300 }, deviceScaleFactor: 2 });
      await tab.setContent(html, { waitUntil: "networkidle", timeout: 45000 });
      await tab.evaluate(() => Promise.race([document.fonts.ready, new Promise((r) => setTimeout(r, 5000))]));
      // an item picture that did not load leaves its frame empty instead of a broken-image sign
      const broken = await tab.evaluate(() => [...document.images].filter((i) => !i.complete || !i.naturalWidth).map((i) => ((i.style.visibility = "hidden"), i.src)).length);
      if (broken) console.log(`${name}: ${broken} item picture(s) did not load`);
      out[name] = await tab.screenshot({ fullPage: true, type: "png" });
      await tab.close();
    }
    return out;
  } finally {
    await browser.close();
  }
}
