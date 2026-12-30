// Server-side access to the Albion Online Data Project (AODP) API, shared by the Vercel
// function api/aodp.js and by the Vite dev server (vite.config.ts), so local development
// serves the same responses as production.
//
// Visitors never call AODP themselves: the browser asks /api/aodp/*, Vercel's CDN caches the
// answer for several minutes, and only a cache miss reaches AODP. Every request identifies
// this site and asks for gzip, as the AODP API page asks of services that call it regularly.
//
// The leading underscore keeps this folder from becoming a function of its own on Vercel.

import { gzipSync } from "node:zlib";
import { islandPriceIds } from "./islandData.js";
import { needsSales } from "./worth.js";
import { REGION_IDS, aodpBase, isRegionId } from "./regions.js";

export const USER_AGENT = "BlackmarketReader/1.0 (+https://blackmarketreader.com)";

/** Only the hosts of regions.js can be requested, nothing user-supplied. */
const REGION_ERROR = `region must be one of ${REGION_IDS.join(", ")}`;

const REQUEST_TIMEOUT_MS = 8000;
const GOLD_DAYS = 90;
/** C# ticks (100 ns since 0001-01-01) at the Unix epoch, used by AODP event times. */
const TICKS_AT_UNIX_EPOCH = 621355968000000000;
const TICKS_PER_MS = 10000;

/** Failures are kept this long, so an AODP outage is not retried on every visitor's request. */
const FAILURE_TTL_S = 60;

/**
 * Answers kept in this function instance's memory, by endpoint and region. The CDN cache keys on
 * the full URL, so a request with an extra query parameter would miss it; this cache does not,
 * which keeps AODP to about one call per endpoint, region and cache period per instance.
 */
const memory = new Map();
/** Price lists vary per chest log, so the memory keeps at most this many answers (oldest go first). */
const MEMORY_MAX = 300;

/** Calls to AODP still running, by key: visitors asking the same thing at once share one call. */
const pending = new Map();

async function remembered(key, load) {
  const hit = memory.get(key);
  if (hit && hit.until > Date.now()) return hit.result;
  if (pending.has(key)) return pending.get(key);
  const call = load().finally(() => pending.delete(key));
  pending.set(key, call);
  const result = await call;
  const ttl = result.status === 200 ? result.maxAge : result.status >= 500 ? FAILURE_TTL_S : 0;
  if (ttl > 0) {
    memory.delete(key);
    memory.set(key, { until: Date.now() + ttl * 1000, result });
    while (memory.size > MEMORY_MAX) memory.delete(memory.keys().next().value);
  }
  return result;
}

/** For tests: forget every remembered answer. */
export function clearMemory() {
  memory.clear();
}

export function normalizeRegion(value) {
  const region = String(value || "").toLowerCase();
  return isRegionId(region) ? region : null;
}

async function fetchJson(url) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  try {
    const response = await fetch(url, {
      headers: { "User-Agent": USER_AGENT, "Accept-Encoding": "gzip, deflate", Accept: "application/json" },
      signal: controller.signal
    });
    const text = await response.text();
    let body = null;
    try {
      body = text ? JSON.parse(text) : null;
    } catch {
      body = null;
    }
    return { status: response.status, body };
  } finally {
    clearTimeout(timer);
  }
}

/** MM-DD-YYYY in UTC, the date format the gold endpoint takes. */
function aodpDate(date) {
  const mm = String(date.getUTCMonth() + 1).padStart(2, "0");
  const dd = String(date.getUTCDate()).padStart(2, "0");
  return `${mm}-${dd}-${date.getUTCFullYear()}`;
}

/**
 * Gold price history as [unixSeconds, silverPerGold] pairs, oldest first, one per timestamp.
 * AODP timestamps carry no zone suffix but are UTC.
 */
export function parseGoldHistory(raw) {
  if (!Array.isArray(raw)) return [];
  const byTime = new Map();
  for (const entry of raw) {
    const price = Number(entry && entry.price);
    const stamp = String((entry && entry.timestamp) || "");
    if (!Number.isFinite(price) || price <= 0 || !stamp) continue;
    const ms = Date.parse(/[zZ]|[+-]\d\d:?\d\d$/.test(stamp) ? stamp : `${stamp}Z`);
    if (!Number.isFinite(ms)) continue;
    byTime.set(Math.floor(ms / 1000), Math.round(price));
  }
  return [...byTime.entries()].sort((a, b) => a[0] - b[0]);
}

/**
 * The same history in a tenth of the bytes: the first point, then only what changed from hour to hour;
 * `gaps` has the seconds to the point before where it is not an hour ([index, seconds]).
 * src/features/gold-tracker/goldPack.ts unpacks it.
 */
export function packGold({ points, ...rest }) {
  const gaps = [];
  const steps = points.map(([at, price], i) => {
    if (!i) return price;
    const seconds = at - points[i - 1][0];
    if (seconds !== 3600) gaps.push([i, seconds]);
    return price - points[i - 1][1];
  });
  return { ...rest, start: points[0][0], steps, gaps };
}

function ticksToIso(ticks) {
  const n = Number(ticks);
  if (!Number.isFinite(n) || n <= TICKS_AT_UNIX_EPOCH) return null;
  const ms = (n - TICKS_AT_UNIX_EPOCH) / TICKS_PER_MS;
  const date = new Date(ms);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

/**
 * The confirmed festivities snapshot, reduced to what the site uses. Kind 2 events are the daily
 * crafting bonuses (UniqueName COMMON_<CATEGORY> = +10%, RARE_<CATEGORY> = +20%), kind 1 the
 * weekly activity events, kind 0 internal blockers (dropped).
 */
export function parseFestivities(raw) {
  const events = Array.isArray(raw && raw.Events) ? raw.Events : [];
  const out = [];
  for (const event of events) {
    const kind = Number(event && event.Kind);
    const name = String((event && event.UniqueName) || "").slice(0, 128);
    const start = ticksToIso(event && event.StartTime);
    const end = ticksToIso(event && event.EndTime);
    if ((kind !== 1 && kind !== 2) || !/^[A-Z0-9_]+$/.test(name) || !start || !end) continue;
    out.push({ kind, category: String((event && event.Category) || "").slice(0, 64), name, start, end });
  }
  return {
    confirmed: out.length > 0,
    confirmedAt: typeof (raw && raw.ConfirmedAt) === "string" ? raw.ConfirmedAt : null,
    expiresAt: typeof (raw && raw.ExpiresAt) === "string" ? raw.ExpiresAt : null,
    events: out
  };
}

/**
 * Each handler returns { status, body, maxAge } and never throws. maxAge is the CDN cache time
 * in seconds; 0 means "do not cache" (used for upstream failures).
 */
export async function getGold(regionInput, now = new Date()) {
  const region = normalizeRegion(regionInput);
  if (!region) return { status: 400, body: { error: REGION_ERROR }, maxAge: 0 };
  return remembered(`gold:${region}`, async () => {
    const from = new Date(now.getTime() - GOLD_DAYS * 24 * 3600 * 1000);
    const url = `${aodpBase(region)}/gold?date=${aodpDate(from)}&end_date=${aodpDate(new Date(now.getTime() + 24 * 3600 * 1000))}`;
    try {
      const { status, body } = await fetchJson(url);
      if (status !== 200) return { status: 502, body: { error: "gold prices unavailable" }, maxAge: 0 };
      const points = parseGoldHistory(body);
      if (!points.length) return { status: 502, body: { error: "gold prices unavailable" }, maxAge: 0 };
      return { status: 200, body: { region, fetchedAt: now.toISOString(), points }, maxAge: 600 };
    } catch {
      return { status: 502, body: { error: "gold prices unavailable" }, maxAge: 0 };
    }
  });
}

export async function getFestivities(regionInput, now = new Date()) {
  const region = normalizeRegion(regionInput);
  if (!region) return { status: 400, body: { error: REGION_ERROR }, maxAge: 0 };
  return remembered(`festivities:${region}`, async () => {
    const url = `${aodpBase(region)}/festivities`;
    try {
      const { status, body } = await fetchJson(url);
      // 404 means no snapshot is confirmed yet (it needs reports from several players): a normal
      // answer, cached briefly so the page picks the snapshot up soon after it appears.
      if (status === 404) {
        return { status: 200, body: { region, fetchedAt: now.toISOString(), confirmed: false, confirmedAt: null, expiresAt: null, events: [] }, maxAge: 300 };
      }
      if (status !== 200) return { status: 502, body: { error: "festivities unavailable" }, maxAge: 0 };
      return { status: 200, body: { region, fetchedAt: now.toISOString(), ...parseFestivities(body) }, maxAge: 600 };
    } catch {
      return { status: 502, body: { error: "festivities unavailable" }, maxAge: 0 };
    }
  });
}

/** Markets the Loot Split values items in. Brecilien is left out: few orders, odd prices. */
const PRICE_CITIES = ["Black Market", "Caerleon", "Bridgewatch", "Fort Sterling", "Lymhurst", "Martlock", "Thetford"];
const PRICE_MAX_IDS = 300;
const PRICE_CHUNK = 100;
/** Orders older than this are ignored: they are probably filled or cancelled by now. */
const PRICE_FRESH_MS = 72 * 3600 * 1000;
const ITEM_ID = /^[A-Z0-9_]{2,80}(@[1-4])?$/;

/** "T4_BAG,T5_2H_CROSSBOW@1" -> sorted unique ids, or null when anything looks wrong. */
export function parseItemIds(value) {
  const ids = [...new Set(String(value || "").split(",").map((id) => id.trim()).filter(Boolean))];
  if (!ids.length || ids.length > PRICE_MAX_IDS || !ids.every((id) => ITEM_ID.test(id))) return null;
  return ids.sort();
}

const fresh = (price, stamp, now) => {
  const ms = Date.parse(/[zZ]$/.test(String(stamp)) ? stamp : `${stamp}Z`);
  return price > 0 && Number.isFinite(ms) && now.getTime() - ms <= PRICE_FRESH_MS ? price : 0;
};

/** Caerleon and the royal cities, in the order the per-city price arrays use. */
const MARKET_CITIES = PRICE_CITIES.slice(1);

/**
 * AODP rows -> { [itemId]: [[quality, bm, buys, sells], ...] }, buys and sells one price per city
 * in MARKET_CITIES order (0 = none). bm: best Black Market buy order; buys: city buy orders (sell
 * instantly); sells: city sell orders to list against, a listing above 1.5x the cities' median
 * dropped so one stale listing does not win.
 */
export function parsePrices(raw, now = new Date()) {
  const cells = new Map();
  for (const row of Array.isArray(raw) ? raw : []) {
    const id = String(row?.item_id || "");
    const quality = Number(row?.quality);
    if (!ITEM_ID.test(id) || !(quality >= 1 && quality <= 5)) continue;
    const key = `${id}|${quality}`;
    const cell = cells.get(key) || { id, quality, bm: 0, buys: MARKET_CITIES.map(() => 0), sells: MARKET_CITIES.map(() => 0) };
    const buy = fresh(Number(row.buy_price_max), row.buy_price_max_date, now);
    const sell = fresh(Number(row.sell_price_min), row.sell_price_min_date, now);
    const city = MARKET_CITIES.indexOf(row.city);
    if (row.city === "Black Market") cell.bm = Math.max(cell.bm, buy);
    else if (city >= 0) {
      cell.buys[city] = Math.max(cell.buys[city], buy);
      if (sell) cell.sells[city] = cell.sells[city] ? Math.min(cell.sells[city], sell) : sell;
    }
    cells.set(key, cell);
  }
  const out = {};
  for (const cell of cells.values()) {
    const listed = cell.sells.filter(Boolean).sort((a, b) => a - b);
    if (listed.length) {
      const cap = listed[Math.floor((listed.length - 1) / 2)] * 1.5;
      cell.sells = cell.sells.map((price) => (price <= cap ? price : 0));
    }
    if (!cell.bm && !cell.buys.some(Boolean) && !cell.sells.some(Boolean)) continue;
    (out[cell.id] ||= []).push([cell.quality, cell.bm, cell.buys, cell.sells]);
  }
  for (const rows of Object.values(out)) rows.sort((a, b) => a[0] - b[0]);
  return out;
}

export async function getPrices(regionInput, idsInput, now = new Date()) {
  const region = normalizeRegion(regionInput);
  if (!region) return { status: 400, body: { error: REGION_ERROR }, maxAge: 0 };
  const ids = parseItemIds(idsInput);
  if (!ids) return { status: 400, body: { error: `ids must be 1-${PRICE_MAX_IDS} item ids` }, maxAge: 0 };
  const locations = encodeURIComponent(PRICE_CITIES.join(","));
  // the same list from another visitor is answered from memory, even when the CDN misses
  return remembered(`prices:${region}:${ids.join(",")}`, async () => {
    try {
      // the chunks run side by side, so a full list takes one AODP round trip, not three
      const chunks = [];
      for (let i = 0; i < ids.length; i += PRICE_CHUNK) chunks.push(ids.slice(i, i + PRICE_CHUNK));
      const answers = await Promise.all(
        chunks.map((chunk) =>
          fetchJson(`${aodpBase(region)}/prices/${chunk.map(encodeURIComponent).join(",")}.json?locations=${locations}&qualities=1,2,3,4,5`)
        )
      );
      if (answers.some(({ status, body }) => status !== 200 || !Array.isArray(body))) return { status: 502, body: { error: "prices unavailable" }, maxAge: 0 };
      const rows = answers.flatMap(({ body }) => body);
      return { status: 200, body: { region, fetchedAt: now.toISOString(), prices: parsePrices(rows, now) }, maxAge: 300 };
    } catch {
      return { status: 502, body: { error: "prices unavailable" }, maxAge: 0 };
    }
  });
}

/** Every market the Price Checker shows, Brecilien included. */
const QUOTE_CITIES = [...PRICE_CITIES, "Brecilien"];
/** One item's enchantment levels, .0 to .4. */
const QUOTE_MAX_IDS = 5;
/** AODP history resolutions in hours: daily points over a month, or four a day for the last weeks. */
const HISTORY_SCALES = new Set([6, 24]);

const unixSeconds = (stamp) => {
  const ms = Date.parse(/[zZ]$/.test(String(stamp)) ? stamp : `${stamp}Z`);
  return Number.isFinite(ms) && ms > 0 ? Math.floor(ms / 1000) : 0;
};

const cityOrder = (city) => QUOTE_CITIES.indexOf(city);

/**
 * AODP current prices -> [[id, city, quality, sell, sellAt, buy, buyAt], ...]: the lowest sell order
 * and the highest buy order per market and quality, each with the unix time a player last saw it
 * (0 = none). Old prices stay in on purpose: the Price Checker shows how old each one is.
 */
export function parseQuotes(raw) {
  const out = [];
  for (const row of Array.isArray(raw) ? raw : []) {
    const id = String(row?.item_id || "");
    const city = String(row?.city || "");
    const quality = Number(row?.quality);
    if (!ITEM_ID.test(id) || cityOrder(city) < 0 || !(quality >= 1 && quality <= 5)) continue;
    const sellAt = unixSeconds(row.sell_price_min_date);
    const buyAt = unixSeconds(row.buy_price_max_date);
    const sell = sellAt ? Math.max(0, Math.round(Number(row.sell_price_min) || 0)) : 0;
    const buy = buyAt ? Math.max(0, Math.round(Number(row.buy_price_max) || 0)) : 0;
    if (!sell && !buy) continue;
    out.push([id, city, quality, sell, sell ? sellAt : 0, buy, buy ? buyAt : 0]);
  }
  return out.sort((a, b) => a[0].localeCompare(b[0]) || cityOrder(a[1]) - cityOrder(b[1]) || a[2] - b[2]);
}

/** AODP history -> [[city, quality, [[unixSeconds, averagePrice, itemsSold], ...]], ...], oldest point first. */
export function parseHistory(raw) {
  const out = [];
  for (const series of Array.isArray(raw) ? raw : []) {
    const city = String(series?.location || "");
    const quality = Number(series?.quality);
    if (cityOrder(city) < 0 || !(quality >= 1 && quality <= 5) || !Array.isArray(series.data)) continue;
    const points = [];
    for (const point of series.data) {
      const t = unixSeconds(point?.timestamp);
      const price = Math.round(Number(point?.avg_price) || 0);
      if (t && price > 0) points.push([t, price, Math.max(0, Math.round(Number(point.item_count) || 0))]);
    }
    if (points.length) out.push([city, quality, points.sort((a, b) => a[0] - b[0])]);
  }
  return out.sort((a, b) => cityOrder(a[0]) - cityOrder(b[0]) || a[1] - b[1]);
}

export async function getQuotes(regionInput, idsInput, now = new Date()) {
  const region = normalizeRegion(regionInput);
  if (!region) return { status: 400, body: { error: REGION_ERROR }, maxAge: 0 };
  const ids = parseItemIds(idsInput);
  if (!ids || ids.length > QUOTE_MAX_IDS) return { status: 400, body: { error: `ids must be 1-${QUOTE_MAX_IDS} item ids` }, maxAge: 0 };
  const locations = encodeURIComponent(QUOTE_CITIES.join(","));
  return remembered(`quotes:${region}:${ids.join(",")}`, async () => {
    try {
      const url = `${aodpBase(region)}/prices/${ids.map(encodeURIComponent).join(",")}.json?locations=${locations}&qualities=1,2,3,4,5`;
      const { status, body } = await fetchJson(url);
      if (status !== 200 || !Array.isArray(body)) return { status: 502, body: { error: "prices unavailable" }, maxAge: 0 };
      return { status: 200, body: { region, fetchedAt: now.toISOString(), quotes: parseQuotes(body) }, maxAge: 300 };
    } catch {
      return { status: 502, body: { error: "prices unavailable" }, maxAge: 0 };
    }
  });
}

export async function getHistory(regionInput, idInput, scaleInput, now = new Date()) {
  const region = normalizeRegion(regionInput);
  if (!region) return { status: 400, body: { error: REGION_ERROR }, maxAge: 0 };
  const ids = parseItemIds(idInput);
  if (!ids || ids.length !== 1) return { status: 400, body: { error: "id must be one item id" }, maxAge: 0 };
  const scale = Number(scaleInput);
  if (!HISTORY_SCALES.has(scale)) return { status: 400, body: { error: "scale must be 6 or 24" }, maxAge: 0 };
  const locations = encodeURIComponent(QUOTE_CITIES.join(","));
  return remembered(`history:${region}:${ids[0]}:${scale}`, async () => {
    try {
      const url = `${aodpBase(region)}/history/${encodeURIComponent(ids[0])}.json?locations=${locations}&qualities=1,2,3,4,5&time-scale=${scale}`;
      const { status, body } = await fetchJson(url);
      if (status !== 200 || !Array.isArray(body)) return { status: 502, body: { error: "history unavailable" }, maxAge: 0 };
      return { status: 200, body: { region, fetchedAt: now.toISOString(), id: ids[0], scale, series: parseHistory(body) }, maxAge: 3600 };
    } catch {
      return { status: 502, body: { error: "history unavailable" }, maxAge: 0 };
    }
  });
}

/** The last sales count for this long, and are asked for in lists of this length (AODP takes 4096 characters). */
const SALES_DAYS = 60;
const SALES_CHUNK = 60;

/**
 * AODP history of several items -> { [itemId]: [price, pieces sold] }: the middle of what was paid per piece, over
 * all cities and qualities. The middle, not the average: one piece "sold" to a friend for a billion changes nothing.
 */
export function parseSales(raw) {
  const days = new Map();
  for (const series of Array.isArray(raw) ? raw : []) {
    const id = String(series?.item_id || "");
    if (!ITEM_ID.test(id) || !Array.isArray(series.data)) continue;
    for (const { avg_price, item_count } of series.data) {
      const [price, n] = [Math.round(Number(avg_price) || 0), Math.round(Number(item_count) || 0)];
      if (price > 0 && n > 0) days.set(id, [...(days.get(id) ?? []), [price, n]]);
    }
  }
  const out = {};
  for (const [id, list] of days) {
    const sold = list.reduce((sum, [, n]) => sum + n, 0);
    let left = sold / 2;
    const [price] = list.sort((a, b) => a[0] - b[0]).find(([, n]) => (left -= n) <= 0);
    out[id] = [price, sold];
  }
  return out;
}
async function fetchSales(region, ids, now) {
  const from = aodpDate(new Date(now.getTime() - SALES_DAYS * 24 * 3600 * 1000));
  const cities = encodeURIComponent(QUOTE_CITIES.slice(1).join(","));
  const chunks = [];
  for (let i = 0; i < ids.length; i += SALES_CHUNK) chunks.push(ids.slice(i, i + SALES_CHUNK));
  const answers = await Promise.all(
    chunks.map((chunk) => fetchJson(`${aodpBase(region)}/history/${chunk.map(encodeURIComponent).join(",")}.json?locations=${cities}&date=${from}&time-scale=24`))
  );
  if (answers.some(({ status, body }) => status !== 200 || !Array.isArray(body))) throw new Error("sales unavailable");
  return parseSales(answers.flatMap(({ body }) => body));
}
/** What rarely offered items really sold for in the last weeks: { sales: { id: [price, sold] } }. */
export async function getSales(regionInput, idsInput, now = new Date()) {
  const region = normalizeRegion(regionInput);
  if (!region) return { status: 400, body: { error: REGION_ERROR }, maxAge: 0 };
  const ids = parseItemIds(idsInput);
  if (!ids) return { status: 400, body: { error: `ids must be 1-${PRICE_MAX_IDS} item ids` }, maxAge: 0 };
  return remembered(`sales:${region}:${ids.join(",")}`, async () => {
    try {
      return { status: 200, body: { sales: await fetchSales(region, ids, now) }, maxAge: 21600 };
    } catch {
      return { status: 502, body: { error: "sales unavailable" }, maxAge: 0 };
    }
  });
}

/** The markets of the island prices: MARKET_CITIES first, so both price lists have the same order. */
const ISLAND_CITIES = [...MARKET_CITIES, "Brecilien"];
/** Seeds and journals sell slowly: a price counts for this long when nobody saw a newer one. */
const ISLAND_OLD_MS = 14 * 24 * 3600 * 1000;

const middle = (sorted) => sorted[Math.floor((sorted.length - 1) / 2)];

/**
 * AODP rows -> { [itemId]: [sells, buys] }, one price per city in ISLAND_CITIES
 * order (0 = none); of things with a quality (mounts) the cheapest one counts. Fresh prices (72 h) count as they are; older ones only near the middle of the
 * fresh ones. Sell orders far below the middle (typos) or far above it, and buy orders far above
 * what the item sells for, are left out.
 */
export function parseIslandPrices(raw, now = new Date()) {
  const cells = new Map();
  for (const row of Array.isArray(raw) ? raw : []) {
    const city = ISLAND_CITIES.indexOf(row?.city);
    const id = String(row?.item_id || "");
    if (city < 0 || !ITEM_ID.test(id)) continue;
    if (!cells.has(id)) cells.set(id, [ISLAND_CITIES.map(() => null), ISLAND_CITIES.map(() => null)]);
    [
      [row.sell_price_min, row.sell_price_min_date],
      [row.buy_price_max, row.buy_price_max_date]
    ].forEach(([price, stamp], side) => {
      const age = now.getTime() - unixSeconds(stamp) * 1000;
      if (!(Number(price) > 0) || age > ISLAND_OLD_MS) return;
      const [had, next] = [cells.get(id)[side][city], { p: Math.round(Number(price)), fresh: age <= PRICE_FRESH_MS }];
      const better = !had || (had.fresh === next.fresh ? (side ? next.p > had.p : next.p < had.p) : next.fresh);
      if (better) cells.get(id)[side][city] = next;
    });
  }
  const out = {};
  for (const [id, sides] of cells) {
    const [sells, buys] = sides.map((cities) => {
      const seen = cities.filter(Boolean);
      const fresh = seen.filter((c) => c.fresh);
      const mid = middle((fresh.length ? fresh : seen).map((c) => c.p).sort((a, b) => a - b));
      return cities.map((c) => (c && (c.fresh || !fresh.length || (c.p > mid / 2 && c.p < mid * 2)) ? c.p : 0));
    });
    const mid = middle(sells.filter(Boolean).sort((a, b) => a - b));
    const row = mid ? [sells.map((p) => (p > mid / 3 && p < mid * 3 ? p : 0)), buys.map((p) => (p < mid * 1.5 ? p : 0))] : [sells, buys];
    if (row.some((prices) => prices.some(Boolean))) out[id] = row;
  }
  return out;
}

/** Mounts are hardly ever listed in normal quality; everything else on an island has none. */
const HAS_QUALITY = /_MOUNT_/;
/** Everything the Islands tool needs a price of, one list for everybody: { cities, prices }; a price list is [sells, buys, sales?]. */
export async function getIslandPrices(regionInput, now = new Date()) {
  const region = normalizeRegion(regionInput);
  if (!region) return { status: 400, body: { error: REGION_ERROR }, maxAge: 0 };
  const locations = encodeURIComponent(ISLAND_CITIES.join(","));
  return remembered(`island:${region}`, async () => {
    try {
      const ids = islandPriceIds();
      const chunks = [];
      for (const [list, qualities] of [[ids.filter((id) => !HAS_QUALITY.test(id)), "1"], [ids.filter((id) => HAS_QUALITY.test(id)), "1,2,3,4,5"]])
        for (let i = 0; i < list.length; i += PRICE_CHUNK) chunks.push([list.slice(i, i + PRICE_CHUNK), qualities]);
      const answers = await Promise.all(chunks.map(([chunk, qualities]) => fetchJson(`${aodpBase(region)}/prices/${chunk.map(encodeURIComponent).join(",")}.json?locations=${locations}&qualities=${qualities}`)));
      if (answers.some(({ status, body }) => status !== 200 || !Array.isArray(body))) return { status: 502, body: { error: "prices unavailable" }, maxAge: 0 };
      const prices = parseIslandPrices(answers.flatMap(({ body }) => body), now);
      const rare = ids.filter((id) => needsSales(prices[id]?.[0] ?? []));
      const sales = rare.length ? await fetchSales(region, rare, now).catch(() => ({})) : {};
      for (const [id, sold] of Object.entries(sales)) prices[id] = [...(prices[id] ?? [ISLAND_CITIES.map(() => 0), ISLAND_CITIES.map(() => 0)]), sold];
      return { status: 200, body: { cities: ISLAND_CITIES, prices }, maxAge: 1800 };
    } catch {
      return { status: 502, body: { error: "prices unavailable" }, maxAge: 0 };
    }
  });
}

/**
 * GET /api/aodp/<endpoint>?... — one Vercel function (api/aodp.js, reached through a vercel.json rewrite) and the Vite dev
 * server both answer through this table, so every endpoint is wired in exactly one place.
 *   gold         ?region[&short=1]        hourly gold price, 90 days (short: only the changes)
 *   festivities  ?region                  daily crafting bonuses and weekly events
 *   prices       ?region&ids (<= 300)     Loot Split: best order per city and quality
 *   quotes       ?region&ids (<= 5)       Price Checker: every market's orders with their age
 *   island       ?region                  Islands: seeds, animals, journals and materials per city
 *   sales        ?region&ids (<= 300)     Islands: what rarely offered items sold for lately
 *   history      ?region&id&scale (6|24)  Price Checker: average price and items sold over time
 */
export const AODP_ENDPOINTS = {
  gold: async (query) => {
    const answer = await getGold(query.region);
    return query.short && answer.status === 200 ? { ...answer, body: packGold(answer.body) } : answer;
  },
  festivities: (query) => getFestivities(query.region),
  prices: (query) => getPrices(query.region, query.ids),
  quotes: (query) => getQuotes(query.region, query.ids),
  island: (query) => getIslandPrices(query.region),
  sales: (query) => getSales(query.region, query.ids),
  history: (query) => getHistory(query.region, query.id, query.scale)
};

/** Answers one /api/aodp/<endpoint> request; unknown endpoints get a 404. */
export async function handleAodp(endpoint, query) {
  const route = Object.prototype.hasOwnProperty.call(AODP_ENDPOINTS, endpoint) ? AODP_ENDPOINTS[endpoint] : null;
  if (!route) return { status: 404, body: { error: "unknown endpoint" }, maxAge: 0 };
  return route(query ?? {});
}

/** Answers smaller than this are sent as they are: gzip would not pay off. */
const GZIP_FROM = 2048;

/**
 * Shared response writer for Node's http.ServerResponse (Vercel and the Vite dev server).
 * result: { status, body | raw (a JSON string), maxAge, private?, etag?, gzip? (raw, gzipped) }.
 * - maxAge > 0: public, the CDN keeps it. Otherwise private: never on the CDN.
 * - etag: the browser keeps a private answer and asks again with If-None-Match; an unchanged one
 *   is a 304 without a body.
 * - A private answer is gzipped here, not only by the CDN: what goes from the function to the CDN
 *   counts as Vercel "Fast Origin Transfer", and JSON shrinks to about a quarter. (Public answers
 *   are left to the CDN, which caches them per encoding itself.)
 */
export function sendResult(res, result, req = null) {
  const headers = req?.headers ?? {};
  res.statusCode = result.status;
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  if (result.maxAge > 0) {
    res.setHeader("Cache-Control", `public, max-age=60, s-maxage=${result.maxAge}, stale-while-revalidate=${result.maxAge * 6}`);
    res.end(result.raw ?? JSON.stringify(result.body));
    return;
  }
  res.setHeader("Cache-Control", result.etag ? "private, no-cache" : "no-store");
  if (result.etag) {
    res.setHeader("ETag", result.etag);
    if (result.status === 200 && String(headers["if-none-match"] ?? "") === result.etag) {
      res.statusCode = 304;
      res.end();
      return;
    }
  }
  const text = result.raw ?? JSON.stringify(result.body);
  if (/\bgzip\b/.test(String(headers["accept-encoding"] ?? "")) && text.length >= GZIP_FROM) {
    res.setHeader("Content-Encoding", "gzip");
    res.setHeader("Vary", "Accept-Encoding");
    res.end(result.gzip ?? gzipSync(text));
    return;
  }
  res.end(text);
}
