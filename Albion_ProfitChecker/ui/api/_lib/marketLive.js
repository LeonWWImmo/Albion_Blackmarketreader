// Live market (premium): a snapshot of every dashboard item's current price in all eight markets,
// taken every 30 minutes, so the dashboard can show city flips and Black Market deals as they
// stand now instead of the daily 14-day averages.
//
// Who does what:
// - scripts/market-live.mjs (GitHub Actions, .github/workflows/market-live.yml) asks AODP for
//   the prices (and every few hours the sales volume) and POSTs the result to /api/market/ingest.
//   The fetching runs on GitHub, not in a Vercel function: no 60 s limit, no Vercel CPU time.
// - /api/market/ingest (ACTIONS_CRON_SECRET) stores it in public.market_live, one row per region.
// - /api/market/live hands the snapshot to premium players only (hasPremium in billing.js).
//
// AODP has no order quantities (no order book), only the best prices and when they were seen;
// the volume is what the market history says was sold per day.

import { createHash } from "node:crypto";
import { gunzipSync, gzipSync } from "node:zlib";

/** The markets of a snapshot, in the order every price array uses. */
export const LIVE_LOCATIONS = ["Black Market", "Caerleon", "Bridgewatch", "Fort Sterling", "Lymhurst", "Martlock", "Thetford", "Brecilien"];

const HOSTS = { eu: "europe", us: "west" };
export const LIVE_REGIONS = Object.keys(HOSTS);
const USER_AGENT = "BlackmarketReader/1.0 (+https://blackmarketreader.com)";

/** Item ids per AODP request (the URL stays well below its length limit). */
export const LIVE_CHUNK = 100;
/** Orders older than this are left out: they are probably filled or cancelled by now. */
const PRICE_FRESH_MS = 72 * 3600 * 1000;
/** The sales volume is the average of this many days. */
const VOLUME_DAYS = 7;
const ITEM_ID = /^T[1-8]_[A-Z0-9_]{2,80}(@[1-4])?$/;
const BM = 0;

/** Every dashboard item: the base codes of Data/ItemList.json in tiers 4-8, enchantments 0-4. */
export function liveItemIds(baseCodes) {
  const ids = [];
  for (const base of baseCodes) {
    for (let tier = 4; tier <= 8; tier += 1) {
      for (let enchant = 0; enchant <= 4; enchant += 1) ids.push(`T${tier}_${base}${enchant ? `@${enchant}` : ""}`);
    }
  }
  return ids;
}

const JOURNALS = ["WARRIOR", "HUNTER", "MAGE", "TOOLMAKER"];
const REFINED = ["METALBAR", "PLANKS", "CLOTH", "LEATHER"];
/** what enchanting gear takes: .0 -> .1 runes, .1 -> .2 souls, .2 -> .3 relics (the Enchant Flipper) */
const ENCHANT_MATERIALS = ["RUNE", "SOUL", "RELIC"];

/**
 * Every id a snapshot covers: the dashboard items (Data/ItemList.json) plus what the crafting tools
 * price (public/items-categorized-crafting.json): all recipe items, their artefacts, the refined
 * materials, the journals and the enchanting materials; `extra`: the ids of the other calculators' daily files (raw
 * resources, food, potions and their ingredients).
 */
export function allLiveIds(baseCodes, recipes, extra = []) {
  const items = (recipes?.categories ?? []).flatMap((c) => c.items ?? []);
  const ids = new Set(liveItemIds([...new Set([...baseCodes, ...items.map((i) => i.id).filter(Boolean)])]));
  for (let tier = 4; tier <= 8; tier += 1) {
    for (const artefact of new Set(items.map((i) => i.artifactId).filter(Boolean))) ids.add(`T${tier}_${artefact}`);
    for (const base of REFINED) for (let e = 0; e <= 4; e += 1) ids.add(e ? `T${tier}_${base}_LEVEL${e}@${e}` : `T${tier}_${base}`);
    ids.add(`T${tier}_STONEBLOCK`);
    for (const material of ENCHANT_MATERIALS) ids.add(`T${tier}_${material}`);
    for (const kind of JOURNALS) for (const state of ["EMPTY", "FULL"]) ids.add(`T${tier}_JOURNAL_${kind}_${state}`);
  }
  // the refining calculator also refines T2 and T3
  for (const tier of [2, 3]) for (const base of [...REFINED, "STONEBLOCK"]) ids.add(`T${tier}_${base}`);
  for (const id of extra) if (ITEM_ID.test(id)) ids.add(id);
  return [...ids];
}

const stampMs = (stamp) => Date.parse(/[zZ]$/.test(String(stamp)) ? stamp : `${stamp}Z`);
/** Times in a snapshot are whole minutes since 1970 (smaller than ISO strings, enough precision). */
const toMinute = (ms) => Math.round(ms / 60000);

/** Qualities of gear: Normal, Good, Outstanding, Excellent, Masterpiece. */
export const QUALITIES = 5;

/** A city listing above this times the cities' median is dropped (a stale listing, not a deal). */
const CAP = 1.5;

/** Zeroes the listings above CAP x the median of the cities (the Black Market lists nothing). */
function capListings(cells, priceAt, clear) {
  const listed = cells.filter((cell, at) => at !== BM && cell[priceAt]).map((cell) => cell[priceAt]).sort((a, b) => a - b);
  if (!listed.length) return;
  const cap = listed[Math.floor((listed.length - 1) / 2)] * CAP;
  for (const cell of cells) if (cell[priceAt] > cap) clear(cell);
}

/**
 * AODP price rows -> { [itemId]: cells }, one cell per LIVE_LOCATIONS entry: 0 for nothing, else
 * [sell, sellAt, buy, buyAt] (0 where that side is missing). sell: the cheapest sell order of any
 * quality (what buying costs); buy: the best quality-1 buy order (what selling instantly pays,
 * any quality fills it). Gear listed in a better quality than Normal gets the cheapest sell order
 * of each quality as well: [sell, sellAt, buy, buyAt, normal, good, outstanding, excellent,
 * masterpiece] (what a crafted piece of that quality sells for). A city listing above 1.5x the
 * cities' median is dropped, so one stale listing does not make a fake deal.
 */
export function parseLivePrices(rows, now = new Date()) {
  const fresh = (price, stamp) => {
    const ms = stampMs(stamp);
    return price > 0 && Number.isFinite(ms) && now.getTime() - ms <= PRICE_FRESH_MS ? ms : 0;
  };
  const items = new Map();
  for (const row of Array.isArray(rows) ? rows : []) {
    const id = String(row?.item_id || "");
    const at = LIVE_LOCATIONS.indexOf(row?.city);
    if (!ITEM_ID.test(id) || at < 0) continue;
    // [sell, sellAt, buy, buyAt, ...the cheapest sell order of each quality]
    const cells = items.get(id) || LIVE_LOCATIONS.map(() => [0, 0, 0, 0, 0, 0, 0, 0, 0]);
    const cell = cells[at];
    const quality = Number(row.quality);
    const sell = Number(row.sell_price_min);
    const sellMs = fresh(sell, row.sell_price_min_date);
    if (sellMs && (!cell[0] || sell < cell[0])) [cell[0], cell[1]] = [sell, toMinute(sellMs)];
    const q = 3 + quality;
    if (sellMs && at !== BM && quality >= 1 && quality <= QUALITIES && (!cell[q] || sell < cell[q])) cell[q] = sell;
    const buy = Number(row.buy_price_max);
    const buyMs = quality === 1 ? fresh(buy, row.buy_price_max_date) : 0;
    if (buyMs && buy > cell[2]) [cell[2], cell[3]] = [buy, toMinute(buyMs)];
    items.set(id, cells);
  }
  const out = {};
  for (const [id, cells] of items) {
    capListings(cells, 0, (cell) => ([cell[0], cell[1]] = [0, 0]));
    for (let q = 4; q < 4 + QUALITIES; q++) capListings(cells, q, (cell) => (cell[q] = 0));
    if (cells.every((cell) => !cell[0] && !cell[2])) continue;
    // the qualities only for gear that is listed better than Normal somewhere (keeps the snapshot small)
    const graded = cells.some((cell) => cell.slice(5).some(Boolean));
    out[id] = cells.map((cell) => (cell[0] || cell[2] ? (graded ? cell : cell.slice(0, 4)) : 0));
  }
  return out;
}

export function parseLiveVolume(rows, now = new Date()) {
  const since = now.getTime() - VOLUME_DAYS * 86400000;
  const sums = new Map();
  for (const row of Array.isArray(rows) ? rows : []) {
    const id = String(row?.item_id || "");
    const at = LIVE_LOCATIONS.indexOf(row?.location);
    if (!ITEM_ID.test(id) || at < 0 || !Array.isArray(row.data)) continue;
    const cells = sums.get(id) || LIVE_LOCATIONS.map(() => [0, 0]);
    for (const point of row.data) {
      const count = Number(point?.item_count);
      const price = Number(point?.avg_price);
      if (!(count > 0) || !(price > 0) || !(stampMs(point.timestamp) >= since)) continue;
      cells[at][0] += count;
      cells[at][1] += count * price;
    }
    sums.set(id, cells);
  }
  const out = {};
  for (const [id, cells] of sums) {
    if (cells.every(([count]) => !count)) continue;
    out[id] = cells.map(([count, silver]) => (count ? [Math.round((count / VOLUME_DAYS) * 10) / 10, Math.round(silver / count)] : 0));
  }
  return out;
}

const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** GET an AODP url as JSON with gzip (AODP throttles clients without it), retried on 429/5xx. */
async function aodpJson(url, { fetchImpl = fetch, retries = 3, wait = pause } = {}) {
  for (let attempt = 0; ; attempt += 1) {
    const response = await fetchImpl(url, {
      headers: { "User-Agent": USER_AGENT, "Accept-Encoding": "gzip, deflate", Accept: "application/json" },
      signal: AbortSignal.timeout(20000)
    });
    if (response.ok) return response.json();
    if (attempt >= retries || !(response.status === 429 || response.status >= 500)) throw new Error(`AODP ${response.status} for ${url.slice(0, 120)}`);
    await wait(response.status === 429 ? 30000 * (attempt + 1) : 3000 * (attempt + 1));
  }
}

/**
 * Asks AODP for every id in chunks, `concurrency` at a time with a short pause between rounds (be
 * nice to the community server). part "prices" (all qualities) or "volume" (daily history). Returns
 * the raw rows.
 */
export async function fetchRows(region, ids, part, { fetchImpl = fetch, wait = pause, gapMs = 150, concurrency = 1, retries = 3 } = {}) {
  const host = HOSTS[region];
  if (!host) throw new Error(`unknown region ${region}`);
  const locations = encodeURIComponent(LIVE_LOCATIONS.join(","));
  const urls = [];
  for (let i = 0; i < ids.length; i += LIVE_CHUNK) {
    const chunk = ids.slice(i, i + LIVE_CHUNK).map(encodeURIComponent).join(",");
    urls.push(
      part === "prices"
        ? `https://${host}.albion-online-data.com/api/v2/stats/prices/${chunk}.json?locations=${locations}`
        : `https://${host}.albion-online-data.com/api/v2/stats/history/${chunk}?locations=${locations}&time-scale=24`
    );
  }
  const rows = [];
  for (let i = 0; i < urls.length; i += concurrency) {
    const bodies = await Promise.all(urls.slice(i, i + concurrency).map((url) => aodpJson(url, { fetchImpl, wait, retries })));
    for (const body of bodies) if (Array.isArray(body)) rows.push(...body);
    if (gapMs) await wait(gapMs);
  }
  return rows;
}

/** fetchRows, parsed into a snapshot part. */
export async function fetchLive(region, ids, part, { now = new Date(), ...opts } = {}) {
  const rows = await fetchRows(region, ids, part, opts);
  return part === "prices" ? parseLivePrices(rows, now) : parseLiveVolume(rows, now);
}

/**
 * The snapshots this function instance has: per region the answer as JSON and gzipped, with an
 * ETag. A visitor's request only asks the database for the two timestamps (and at most once a
 * minute); the ~1 MB snapshot itself is read again only when a newer one was stored. Without
 * this, every page view of every premium player read the whole snapshot out of Supabase.
 */
const liveCache = new Map();
const RECHECK_MS = 60_000;

export async function liveAnswer(store, region, nowMs = Date.now()) {
  const hit = liveCache.get(region);
  if (hit && nowMs - hit.checkedAt < RECHECK_MS) return hit;
  const stamp = await store.stamp(region);
  if (!stamp?.pricesAt) return null;
  const key = `${stamp.pricesAt}|${stamp.volumeAt ?? ""}`;
  if (hit && hit.key === key) {
    hit.checkedAt = nowMs;
    return hit;
  }
  const row = await store.read(region);
  if (!row?.prices) return null;
  const raw = JSON.stringify({ region, locations: LIVE_LOCATIONS, pricesAt: row.pricesAt, volumeAt: row.volumeAt ?? null, prices: row.prices, volume: row.volume ?? {} });
  const entry = { key, raw, gzip: gzipSync(raw), etag: `"${createHash("sha1").update(`${region}|${key}`).digest("base64url").slice(0, 20)}"`, checkedAt: nowMs };
  liveCache.set(region, entry);
  return entry;
}

/** For tests: forget the kept snapshots. */
export function clearLiveCache() {
  liveCache.clear();
  teaserCache.clear();
}

/**
 * The free previews of the premium tools, worked out once per snapshot from the snapshot liveAnswer
 * already holds; only a few rows leave the server:
 * - city: the City Crafter's (cityTeaser.js), Lymhurst's top 3 crafts
 * - flips: the City Flipper's (flipTeaser.js), each city's potential and Lymhurst's top 3 flips
 * - enchant: the Enchant Flipper's (enchantTeaser.js), Lymhurst's top 3 enchants and the best one's ladder
 * - focus: the Focus Planner's (focusTeaser.js), what 10k / 20k / 30k focus earn and each plan's first 3 crafts
 */
export const TEASER_TOOLS = ["city", "flips", "enchant", "focus"];
const teaserCache = new Map();

async function teaserBody(tool, snap, region, nowMinute) {
  if (tool === "flips") {
    const { flipTeaser } = await import("./flipTeaser.js");
    return { region, pricesAt: snap.pricesAt, ...flipTeaser(snap, nowMinute) };
  }
  if (tool === "enchant") {
    const { enchantTeaser } = await import("./enchantTeaser.js");
    return { region, pricesAt: snap.pricesAt, ...enchantTeaser(snap, nowMinute) };
  }
  if (tool === "focus") {
    const { focusTeaser } = await import("./focusTeaser.js");
    return { region, pricesAt: snap.pricesAt, ...focusTeaser(snap, undefined, nowMinute) };
  }
  const { cityTeaser, TEASER_SETTINGS } = await import("./cityTeaser.js");
  return { region, pricesAt: snap.pricesAt, settings: TEASER_SETTINGS, cities: cityTeaser(snap, undefined, nowMinute) };
}

export async function teaserAnswer(store, region, nowMs = Date.now(), tool = "city") {
  const live = await liveAnswer(store, region, nowMs);
  if (!live) return null;
  const hit = teaserCache.get(`${region}:${tool}`);
  if (hit && hit.key === live.key) return hit;
  const body = await teaserBody(tool, JSON.parse(live.raw), region, Math.round(nowMs / 60000));
  const entry = { key: live.key, body };
  teaserCache.set(`${region}:${tool}`, entry);
  return entry;
}

/** The bounds an ingested snapshot must stay in (a broken job must not store garbage). */
const MAX_ITEMS = 20000;
/**
 * Fewer items than this and AODP answered nearly empty (busy, or nothing seen for days): keep the
 * stored snapshot rather than show every tool "fresh" prices with nothing in them. A full one has
 * about 7.000 items with prices and 4.000 with volume.
 */
export const MIN_ITEMS = { prices: 1000, volume: 500 };

function validCells(map, ...widths) {
  if (!map || typeof map !== "object" || Array.isArray(map)) return false;
  const entries = Object.entries(map);
  if (entries.length > MAX_ITEMS) return false;
  return entries.every(
    ([id, cells]) =>
      ITEM_ID.test(id) &&
      Array.isArray(cells) &&
      cells.length === LIVE_LOCATIONS.length &&
      cells.every((cell) => cell === 0 || (Array.isArray(cell) && widths.includes(cell.length) && cell.every((n) => Number.isFinite(n) && n >= 0)))
  );
}

/**
 * /api/market/<action>:
 * - POST ingest {region, prices?, volume?}: the GitHub job stores a snapshot part (actions secret)
 * - GET live?region=: the latest snapshot, premium players only
 * - GET teaser?region=&tool=city|flips|enchant|focus: a premium tool's free preview (teaserAnswer), for everyone
 * deps: store (read / write), actionsSecret, userFromToken, premium(userId), now()
 */
export async function handleMarket(action, req, deps) {
  if (action === "ingest") {
    if (req.method !== "POST") return { status: 405, body: { error: "POST only" }, maxAge: 0 };
    if (!deps.actionsSecret || req.token !== deps.actionsSecret) return { status: 401, body: { error: "not allowed" }, maxAge: 0 };
    const body = req.body ?? {};
    if (!LIVE_REGIONS.includes(body.region)) return { status: 400, body: { error: "region must be eu or us" }, maxAge: 0 };
    const { prices, volume } = body;
    if (prices === undefined && volume === undefined) return { status: 400, body: { error: "nothing to store" }, maxAge: 0 };
    if ((prices !== undefined && !validCells(prices, 4, 4 + QUALITIES)) || (volume !== undefined && !validCells(volume, 2))) {
      return { status: 400, body: { error: "bad snapshot" }, maxAge: 0 };
    }
    const least = deps.minItems ?? MIN_ITEMS;
    if ((prices !== undefined && Object.keys(prices).length < least.prices) || (volume !== undefined && Object.keys(volume).length < least.volume)) {
      return { status: 422, body: { error: "snapshot nearly empty, the stored one is kept" }, maxAge: 0 };
    }
    if (!deps.store) return { status: 503, body: { error: "storage not configured" }, maxAge: 0 };
    const at = deps.now().toISOString();
    await deps.store.write(body.region, { ...(prices ? { prices, pricesAt: at } : {}), ...(volume ? { volume, volumeAt: at } : {}) });
    // the job fetches the slow-moving volume only when the stored one has aged (see scripts/market-live.mjs)
    const stamp = await deps.store.stamp(body.region);
    return {
      status: 200,
      body: { region: body.region, prices: prices ? Object.keys(prices).length : null, volume: volume ? Object.keys(volume).length : null, volumeAt: stamp?.volumeAt ?? null },
      maxAge: 0
    };
  }

  if (action === "live") {
    if (req.method !== "GET") return { status: 405, body: { error: "GET only" }, maxAge: 0 };
    const region = String(req.query?.region ?? "");
    if (!LIVE_REGIONS.includes(region)) return { status: 400, body: { error: "region must be eu or us" }, maxAge: 0 };
    const user = req.token ? await deps.userFromToken(req.token) : null;
    if (!user) return { status: 401, body: { error: "Sign in to see the live market." }, maxAge: 0 };
    if (!deps.premium || !(await deps.premium(user.id))) return { status: 403, body: { error: "The live market is part of premium." }, maxAge: 0 };
    const answer = deps.store ? await liveAnswer(deps.store, region, deps.now().getTime()) : null;
    if (!answer) return { status: 404, body: { error: "No live snapshot yet, the next one comes within 30 minutes." }, maxAge: 0 };
    // premium data: private (never on the CDN); the browser keeps it and asks with the ETag
    return { status: 200, raw: answer.raw, gzip: answer.gzip, etag: answer.etag, maxAge: 0 };
  }

  if (action === "teaser") {
    if (req.method !== "GET") return { status: 405, body: { error: "GET only" }, maxAge: 0 };
    const region = String(req.query?.region ?? "");
    if (!LIVE_REGIONS.includes(region)) return { status: 400, body: { error: "region must be eu or us" }, maxAge: 0 };
    const tool = String(req.query?.tool ?? "city");
    if (!TEASER_TOOLS.includes(tool)) return { status: 400, body: { error: `tool must be ${TEASER_TOOLS.join(" or ")}` }, maxAge: 0 };
    const answer = deps.store ? await teaserAnswer(deps.store, region, deps.now().getTime(), tool) : null;
    if (!answer) return { status: 404, body: { error: "No live snapshot yet, the next one comes within 30 minutes." }, maxAge: 0 };
    // the same for everyone: the CDN keeps it until the next snapshot is near
    return { status: 200, body: answer.body, maxAge: 600 };
  }

  return { status: 404, body: { error: "unknown action" }, maxAge: 0 };
}

/**
 * The snapshot parts are stored gzipped (base64 text): a read moves ~a quarter of the bytes out of
 * Supabase (egress), and a fresh snapshot is read by every warm function instance every 30 minutes.
 */
const pack = (value) => gzipSync(JSON.stringify(value)).toString("base64");
const unpack = (text) => (text ? JSON.parse(gunzipSync(Buffer.from(text, "base64")).toString("utf8")) : null);

/** public.market_live in Supabase (service role only: RLS on, no policies). */
export function createMarketStore(db) {
  return {
    /** Only when the region's snapshot parts were stored: a few bytes instead of the snapshot. */
    async stamp(region) {
      const { data, error } = await db.from("market_live").select("prices_at, volume_at").eq("region", region).maybeSingle();
      if (error) throw error;
      return data ? { pricesAt: data.prices_at, volumeAt: data.volume_at } : null;
    },
    async read(region) {
      const { data, error } = await db.from("market_live").select("prices_gz, prices_at, volume_gz, volume_at").eq("region", region).maybeSingle();
      if (error) throw error;
      return data ? { prices: unpack(data.prices_gz), pricesAt: data.prices_at, volume: unpack(data.volume_gz), volumeAt: data.volume_at } : null;
    },
    async write(region, part) {
      const row = { region };
      if (part.prices) Object.assign(row, { prices_gz: pack(part.prices), prices_at: part.pricesAt });
      if (part.volume) Object.assign(row, { volume_gz: pack(part.volume), volume_at: part.volumeAt });
      const { error } = await db.from("market_live").upsert(row, { onConflict: "region" });
      if (error) throw error;
    }
  };
}

/** The same in memory, for tests and `npm run dev`. */
export function createMemoryMarketStore() {
  const rows = new Map();
  return {
    async stamp(region) {
      const row = rows.get(region);
      return row ? { pricesAt: row.pricesAt ?? null, volumeAt: row.volumeAt ?? null } : null;
    },
    async read(region) {
      return rows.get(region) ?? null;
    },
    async write(region, part) {
      rows.set(region, { ...(rows.get(region) ?? {}), ...part });
    }
  };
}
