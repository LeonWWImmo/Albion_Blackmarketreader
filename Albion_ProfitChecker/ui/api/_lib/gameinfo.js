// Albion's own killboard API ("gameinfo"): guilds, their members and their fights. Public, no key.
// It sends no CORS header for our site, so the browser reaches it through api/guild.js.
// Answers are remembered per warm function instance, the same way api/_lib/aodp.js does it.

import { REGIONS } from "./regions.js";

/** Killboard host per region (regions.js). */
const HOSTS = Object.fromEntries(REGIONS.map((r) => [r.id, r.gameinfo]));
const USER_AGENT = "BlackmarketReader/1.0 (+https://blackmarketreader.com)";
/**
 * How long one request may take. The Americas killboard often needs several seconds and now and
 * then over 8 (measured 2026-11-22: about 3 in 10 uncached requests), so it gets longer; the
 * Singapore one (Asia) is far from most servers too and gets the same.
 */
const REQUEST_TIMEOUT_MS = { eu: 8000, us: 16_000, asia: 16_000 };
const ATTEMPTS = 2;
const RETRY_PAUSE_MS = 1500;
/**
 * Albion's own cache in front of the killboard sometimes hands out a page that is hours or days
 * old (its Age header says so). Such an answer is asked for once more, past that cache.
 */
const STALE_AGE_S = 900;
const CACHE_MS = 10 * 60 * 1000;
const CACHE_MAX = 200;
const GUILD_ID = /^[A-Za-z0-9_-]{10,40}$/;

/** At most this many requests to one killboard host at a time per instance: bursts get a server blocked. */
const HOST_AT_ONCE = 4;
/** After a block (403) the host is not asked at all for this long: asking on only makes the block last. */
const BLOCK_PAUSE_MS = 5 * 60_000;

const memory = new Map();
const pending = new Map();
/** Per host: requests running, requests waiting for a turn, and until when it blocks us. */
const lanes = new Map();

export const isRegion = (value) => Object.prototype.hasOwnProperty.call(HOSTS, value);
export const isGuildId = (value) => typeof value === "string" && GUILD_ID.test(value);

/** For tests: forget every remembered answer. */
export function clearGameinfoMemory() {
  memory.clear();
  pending.clear();
  lanes.clear();
}

/** A gameinfo error the caller can show: `status` is what our API answers. */
export class GameinfoError extends Error {
  constructor(message, status) {
    super(message);
    this.status = status;
  }
}

function laneOf(url) {
  const host = new URL(url).host;
  if (!lanes.has(host)) lanes.set(host, { running: 0, waiting: [], blockedUntil: 0 });
  return lanes.get(host);
}

/** Runs `task` when the host has a free turn; a finished one hands its turn straight to the next. */
async function inLane(lane, task) {
  if (lane.running < HOST_AT_ONCE) lane.running++;
  else await new Promise((resolve) => lane.waiting.push(resolve));
  try {
    return await task();
  } finally {
    const next = lane.waiting.shift();
    if (next) next();
    else lane.running--;
  }
}

const blocked = () => new GameinfoError("Albion's killboard blocks this server (403), not asking for a few minutes", 502);

const timeoutFor = (url) => REQUEST_TIMEOUT_MS[Object.keys(HOSTS).find((id) => url.startsWith(`${HOSTS[id]}/`))] ?? REQUEST_TIMEOUT_MS.eu;

/** The same address past Albion's cache: a parameter it does not know, the same for 5 minutes. */
const pastCache = (url) => `${url}${url.includes("?") ? "&" : "?"}_=${Math.floor(Date.now() / 300_000)}`;

/** A killboard answer as JSON; a stale one from Albion's cache is asked for once more past it. */
async function fetchJson(url) {
  const first = await fetchFresh(url);
  if (first.age <= STALE_AGE_S) return first.body;
  try {
    return (await fetchFresh(pastCache(url))).body;
  } catch {
    // the old page is still better than none
    return first.body;
  }
}

async function fetchFresh(url) {
  const lane = laneOf(url);
  let last = null;
  for (let attempt = 1; attempt <= ATTEMPTS; attempt++) {
    if (lane.blockedUntil > Date.now()) throw blocked();
    try {
      const res = await inLane(lane, async () => {
        // blocked while this one waited for its turn
        if (lane.blockedUntil > Date.now()) throw blocked();
        const answer = await fetch(url, { headers: { "User-Agent": USER_AGENT, Accept: "application/json" }, signal: AbortSignal.timeout(timeoutFor(url)) });
        return { status: answer.status, body: answer.ok ? await answer.json() : null, age: Number(answer.headers?.get?.("age")) || 0 };
      });
      if (res.status === 404) throw new GameinfoError("not found", 404);
      if (res.body !== null) return { body: res.body, age: res.age };
      last = new GameinfoError(`Albion's killboard answered ${res.status}`, 502);
      // Cloudflare in front of the killboard blocks this server's address: asking again only makes it worse
      if (res.status === 403) {
        lane.blockedUntil = Date.now() + BLOCK_PAUSE_MS;
        break;
      }
    } catch (error) {
      if (error instanceof GameinfoError && error.status === 404) throw error;
      last = error instanceof GameinfoError ? error : new GameinfoError("Albion's killboard did not answer", 502);
    }
    if (attempt < ATTEMPTS) await new Promise((resolve) => setTimeout(resolve, RETRY_PAUSE_MS));
  }
  throw last;
}

/**
 * Can this server reach the region's killboard right now: "ok", "blocked" (Cloudflare refuses this
 * server's address, 403) or "down" (an error or no answer). For the daily health check.
 */
export async function probeKillboard(region) {
  const url = `${HOSTS[region]}/battles?limit=1&offset=0&sort=recent`;
  const lane = laneOf(url);
  if (lane.blockedUntil > Date.now()) return { state: "blocked", code: 403, ms: 0 };
  const started = Date.now();
  try {
    const code = await inLane(lane, async () => {
      const res = await fetch(url, { headers: { "User-Agent": USER_AGENT, Accept: "application/json" }, signal: AbortSignal.timeout(timeoutFor(url)) });
      await res.body?.cancel();
      return res.status;
    });
    if (code === 403) lane.blockedUntil = Date.now() + BLOCK_PAUSE_MS;
    return { state: code === 403 ? "blocked" : code >= 200 && code < 300 ? "ok" : "down", code, ms: Date.now() - started };
  } catch {
    return { state: "down", code: 0, ms: Date.now() - started };
  }
}

/** One request per key at a time, and its answer kept for CACHE_MS; `fresh` skips the kept one. */
async function remembered(key, load, fresh = false) {
  const hit = memory.get(key);
  if (!fresh && hit && hit.until > Date.now()) return hit.value;
  if (pending.has(key)) return pending.get(key);
  const call = load().finally(() => pending.delete(key));
  pending.set(key, call);
  const value = await call;
  memory.delete(key);
  memory.set(key, { until: Date.now() + CACHE_MS, value });
  while (memory.size > CACHE_MAX) memory.delete(memory.keys().next().value);
  return value;
}

const num = (value) => (Number.isFinite(Number(value)) ? Number(value) : 0);

/** Search results: the guilds whose name matches. */
export function parseSearch(raw) {
  return (raw?.guilds ?? [])
    .filter((g) => isGuildId(g?.Id) && typeof g?.Name === "string")
    .map((g) => ({ id: g.Id, name: g.Name, allianceName: g.AllianceName || null, killFame: num(g.KillFame), deathFame: num(g.DeathFame) }));
}

export function parseGuild(raw) {
  const g = raw?.guild;
  if (!isGuildId(g?.Id)) throw new GameinfoError("unexpected answer from Albion's killboard", 502);
  return {
    id: g.Id,
    name: String(g.Name ?? ""),
    allianceTag: g.AllianceTag || null,
    foundedAt: g.Founded || null,
    killFame: num(g.killFame ?? g.KillFame),
    deathFame: num(g.DeathFame)
  };
}

/** Members with their lifetime fame; Albion refreshes `statsAt` only for players who were active. */
export function parseMembers(raw) {
  if (!Array.isArray(raw)) throw new GameinfoError("unexpected answer from Albion's killboard", 502);
  return raw
    .filter((m) => typeof m?.Id === "string" && typeof m?.Name === "string")
    .map((m) => {
      const stats = m.LifetimeStatistics ?? {};
      const pve = stats.PvE ?? {};
      const gathered = stats.Gathering ?? {};
      return {
        id: m.Id,
        name: m.Name,
        pve: num(pve.Total),
        killFame: num(m.KillFame),
        deathFame: num(m.DeathFame),
        gathering: num(gathered.All?.Total),
        crafting: num(stats.Crafting?.Total),
        fishing: num(stats.FishingFame),
        farming: num(stats.FarmingFame),
        crystal: num(stats.CrystalLeague),
        statsAt: stats.Timestamp && !Number.isNaN(Date.parse(stats.Timestamp)) ? stats.Timestamp : null,
        // where the fame came from, for a member's details (lifetime, not stored)
        pveZones: {
          royal: num(pve.Royal),
          outlands: num(pve.Outlands),
          avalon: num(pve.Avalon),
          hellgate: num(pve.Hellgate),
          corrupted: num(pve.CorruptedDungeon),
          mists: num(pve.Mists)
        },
        resources: {
          fiber: num(gathered.Fiber?.Total),
          hide: num(gathered.Hide?.Total),
          ore: num(gathered.Ore?.Total),
          rock: num(gathered.Rock?.Total),
          wood: num(gathered.Wood?.Total)
        }
      };
    });
}

/** Fights the guild took part in, each with only that guild's players. */
/**
 * The guild with the most players in the fight that is neither the guild nor in its alliance, as
 * "[alliance] guild" (Albion's list does not say where a fight was, so this names the fight).
 */
function mainEnemy(players, guildId) {
  const ally = players.find((p) => p?.guildId === guildId && p.allianceId)?.allianceId ?? null;
  const counts = new Map();
  for (const p of players) {
    if (!p?.guildId || !p.guildName || p.guildId === guildId || (ally && p.allianceId === ally)) continue;
    const seen = counts.get(p.guildId) ?? { name: p.allianceName ? `[${p.allianceName}] ${p.guildName}` : p.guildName, n: 0 };
    seen.n++;
    counts.set(p.guildId, seen);
  }
  let best = null;
  for (const c of counts.values()) if (!best || c.n > best.n) best = c;
  return best ? best.name : null;
}

export function parseBattles(raw, guildId) {
  if (!Array.isArray(raw)) throw new GameinfoError("unexpected answer from Albion's killboard", 502);
  return raw
    .filter((b) => b && b.startTime && b.players)
    .map((b) => ({
      id: b.id,
      startTime: b.startTime,
      players: Object.keys(b.players).length,
      kills: num(b.totalKills),
      fame: num(b.totalFame),
      enemy: mainEnemy(Object.values(b.players), guildId),
      ours: Object.values(b.players)
        .filter((p) => p?.guildId === guildId)
        .map((p) => ({ id: p.id, name: p.name, kills: num(p.kills), deaths: num(p.deaths), killFame: num(p.killFame) }))
    }));
}

/** The gear slots the killboard shows, in the order of Albion's own kill screen. */
export const GEAR_SLOTS = ["MainHand", "OffHand", "Head", "Armor", "Shoes", "Cape", "Bag", "Mount", "Potion", "Food"];
/** At most this many stacks of the victim's bag are kept (a full bag has 48). */
const INVENTORY_MAX = 48;

const piece = (item) => ({ type: String(item.Type), quality: num(item.Quality) || 1, count: num(item.Count) || 1 });

function side(raw) {
  const gear = {};
  for (const slot of GEAR_SLOTS) {
    const item = raw?.Equipment?.[slot];
    if (item?.Type) gear[slot] = piece(item);
  }
  return {
    id: String(raw?.Id ?? ""),
    name: String(raw?.Name ?? ""),
    guildId: raw?.GuildId || null,
    guildName: raw?.GuildName || null,
    allianceName: raw?.AllianceName || null,
    itemPower: Math.round(num(raw?.AverageItemPower)),
    gear
  };
}

/** Killboard events cut down to what the guild killboard shows (Albion sends ~14 KB per event). */
export function parseEvents(raw) {
  if (!Array.isArray(raw)) throw new GameinfoError("unexpected answer from Albion's killboard", 502);
  return raw
    .filter((e) => e && e.EventId && e.TimeStamp && e.Killer && e.Victim)
    .map((e) => ({
      id: num(e.EventId),
      time: e.TimeStamp,
      fame: num(e.TotalVictimKillFame),
      participants: num(e.numberOfParticipants) || (Array.isArray(e.Participants) ? e.Participants.length : 0),
      groupSize: num(e.groupMemberCount) || null,
      area: typeof e.KillArea === "string" && e.KillArea ? e.KillArea : null,
      battleId: num(e.BattleId) || null,
      killer: side(e.Killer),
      victim: {
        ...side(e.Victim),
        // what the victim carried and dropped
        inventory: (Array.isArray(e.Victim.Inventory) ? e.Victim.Inventory : []).filter((item) => item?.Type).slice(0, INVENTORY_MAX).map(piece)
      },
      ...helpersOf(e.Participants)
    }));
}

/** Kept per kill; a big fight's other helpers are summed up in `otherHelpers`. */
const HELPERS_MAX = 10;

/** Everyone who hit or healed for a kill, most damage and healing first. */
function helpersOf(participants) {
  const all = (Array.isArray(participants) ? participants : [])
    .filter((p) => p?.Name)
    .map((p) => ({ name: String(p.Name), guildName: p.GuildName || null, itemPower: Math.round(num(p.AverageItemPower)), damage: Math.round(num(p.DamageDone)), heal: Math.round(num(p.SupportHealingDone)) }))
    .sort((a, b) => b.damage + b.heal - (a.damage + a.heal));
  const rest = all.slice(HELPERS_MAX);
  return {
    helpers: all.slice(0, HELPERS_MAX),
    otherHelpers: rest.length ? { count: rest.length, damage: rest.reduce((t, p) => t + p.damage, 0), heal: rest.reduce((t, p) => t + p.heal, 0) } : null
  };
}

/** Albion's own top lists answer empty: the top guilds are summed up from the period's biggest fights. */
export const TOP_RANGES = ["week", "month"];
/** Pages of 51 fights read, biggest first: the ~100 biggest fights of the period. */
const TOP_PAGES = 2;
const TOP_KEPT = 10;

/** Kill fame, kills and deaths per guild over the given fights, most kill fame first. */
export function topGuildsOf(battles) {
  const byGuild = new Map();
  for (const battle of battles) {
    for (const g of Object.values(battle?.guilds ?? {})) {
      if (!isGuildId(g?.id) || typeof g.name !== "string") continue;
      const total = byGuild.get(g.id) ?? { id: g.id, name: g.name, allianceTag: g.alliance || null, killFame: 0, kills: 0, deaths: 0, fights: 0 };
      total.killFame += num(g.killFame);
      total.kills += num(g.kills);
      total.deaths += num(g.deaths);
      total.fights++;
      byGuild.set(g.id, total);
    }
  }
  return [...byGuild.values()].sort((a, b) => b.killFame - a.killFame);
}

/** The guilds with the most kill fame this week (since Monday) or this month (since the 1st), as Albion counts them. */
export async function getTopGuilds(region, range) {
  return remembered(`top:${region}:${range}`, async () => {
    const pages = await Promise.all(
      Array.from({ length: TOP_PAGES }, (_, i) => fetchJson(`${HOSTS[region]}/battles?limit=51&offset=${i * 51}&sort=totalfame&range=${range}`))
    );
    if (!pages.every(Array.isArray)) throw new GameinfoError("unexpected answer from Albion's killboard", 502);
    return topGuildsOf(pages.flat()).slice(0, TOP_KEPT);
  });
}

/** The guild's latest kills (Albion's guild feed has kills only, no deaths). */
export async function getGuildKills(region, id) {
  return remembered(`kills:${region}:${id}`, async () => parseEvents(await fetchJson(`${HOSTS[region]}/events?limit=51&offset=0&guildId=${id}`)));
}

/** A player's latest deaths (Albion keeps the last 10); `fresh` asks Albion again even when an answer is remembered. */
export async function getPlayerDeaths(region, playerId, { fresh = false } = {}) {
  return remembered(`deaths:${region}:${playerId}`, async () => parseEvents(await fetchJson(`${HOSTS[region]}/players/${playerId}/deaths`)), fresh);
}

/** One kill by its number on the killboard, or null when there is none. */
export async function getKill(region, eventId) {
  return remembered(`kill:${region}:${eventId}`, async () => {
    try {
      return parseEvents([await fetchJson(`${HOSTS[region]}/events/${eventId}`)])[0] ?? null;
    } catch (error) {
      if (error.status === 404) return null;
      throw error;
    }
  });
}

/** Kills per question about a character's best ones. */
const PLAYER_KILLS = 20;
/** The name of an avatar or a ring, or "" for anything else. */
const lookName = (v) => (typeof v === "string" && /^\w{1,60}$/.test(v) ? v : "");
/**
 * A character's best kills of a range: "week" (since Monday), "lastWeek", "month" or "lastMonth". Not remembered: asked
 * rarely. `look`: the avatar and the ring the killer wore, the only place where Albion says them.
 */
export async function getPlayerTopKills(region, playerId, range) {
  const raw = await fetchJson(`${HOSTS[region]}/players/${playerId}/topkills?range=${range}&limit=${PLAYER_KILLS}&offset=0`);
  const events = parseEvents(raw);
  const looks = new Map(raw.map((e) => [num(e?.EventId), { avatar: lookName(e?.Killer?.Avatar), ring: lookName(e?.Killer?.AvatarRing) }]));
  return events.map((e) => ({ ...e, look: looks.get(e.id) }));
}

/** The character with exactly this name (capitals aside): { id, name, guildName }, or null. */
export async function findPlayer(region, name) {
  const raw = await fetchJson(`${HOSTS[region]}/search?q=${encodeURIComponent(name)}`);
  if (!Array.isArray(raw?.players)) throw new GameinfoError("unexpected answer from Albion's killboard", 502);
  const same = raw.players.filter((p) => p?.Id && String(p.Name).toLowerCase() === name.toLowerCase());
  const p = same.find((x) => x.Name === name) ?? same[0];
  return p ? { id: String(p.Id), name: String(p.Name), guildName: p.GuildName || null } : null;
}

/** All fame a character ever earned (kills, PvE, gathering, crafting): tells characters of the same name on two servers apart. */
export async function getPlayerFame(region, playerId) {
  const raw = await fetchJson(`${HOSTS[region]}/players/${playerId}`);
  const life = raw?.LifetimeStatistics ?? {};
  return [raw?.KillFame, life.PvE?.Total, life.Gathering?.All?.Total, life.Crafting?.Total, life.FishingFame].reduce((sum, x) => sum + (Number(x) > 0 ? Number(x) : 0), 0);
}

/** All the kill fame a character ever made. */
export async function getPlayerKillFame(region, playerId) {
  return num((await fetchJson(`${HOSTS[region]}/players/${playerId}`))?.KillFame);
}

/** Every kill of one fight, both sides. */
export async function getBattleEvents(region, battleId) {
  return remembered(`battle:${region}:${battleId}`, async () => parseEvents(await fetchJson(`${HOSTS[region]}/events/battle/${battleId}?offset=0&limit=51`)));
}

export async function searchGuilds(region, query) {
  const q = String(query ?? "").trim();
  return remembered(`search:${region}:${q.toLowerCase()}`, async () => parseSearch(await fetchJson(`${HOSTS[region]}/search?q=${encodeURIComponent(q)}`)));
}

export async function getGuild(region, id) {
  return remembered(`guild:${region}:${id}`, async () => parseGuild(await fetchJson(`${HOSTS[region]}/guilds/${id}/data`)));
}

/** `fresh: true` asks Albion again even when an answer is remembered (to double-check an odd one). */
export async function getMembers(region, id, { fresh = false } = {}) {
  return remembered(`members:${region}:${id}`, async () => parseMembers(await fetchJson(`${HOSTS[region]}/guilds/${id}/members`)), fresh);
}

const BATTLE_ID = /^[1-9]\d{0,14}$/;
export const isBattleId = (value) => BATTLE_ID.test(String(value ?? ""));
/** Kills per page of a fight's kill list (Albion's own limit). */
const BATTLE_PAGE = 51;
/** Pages read for one battle report: ~800 kills, more than the biggest fights of a week have. */
export const BATTLE_PAGES_MAX = 16;
/** Pages asked at once: Albion answers 502 when asked for too many. */
const BATTLE_PAGES_AT_ONCE = 4;
/**
 * No new pages are started after this long: a slow killboard (2 tries of 8 s per page) must not run
 * the function past its 60 s. The report is then incomplete.
 */
export const PAGES_BUDGET_MS = 20_000;

/** One fight's totals and every player, guild and alliance in it, as Albion sums them. */
export function parseBattle(raw) {
  if (!raw?.id || !raw.players || !raw.startTime) throw new GameinfoError("unexpected answer from Albion's killboard", 502);
  const totals = (x) => ({ kills: num(x.kills), deaths: num(x.deaths), killFame: num(x.killFame) });
  return {
    id: num(raw.id),
    startTime: raw.startTime,
    endTime: raw.endTime || raw.startTime,
    kills: num(raw.totalKills),
    fame: num(raw.totalFame),
    players: Object.values(raw.players)
      .filter((p) => p?.id && p?.name)
      .map((p) => ({ id: String(p.id), name: String(p.name), guildId: p.guildId || null, guildName: p.guildName || null, allianceId: p.allianceId || null, allianceName: p.allianceName || null, ...totals(p) })),
    guilds: Object.values(raw.guilds ?? {})
      .filter((g) => g?.id && g?.name)
      .map((g) => ({ id: String(g.id), name: String(g.name), allianceName: g.alliance || null, ...totals(g) })),
    alliances: Object.values(raw.alliances ?? {})
      .filter((a) => a?.id && a?.name)
      .map((a) => ({ id: String(a.id), name: String(a.name), ...totals(a) }))
  };
}

const emptyStats = () => ({ damage: 0, assists: 0, healAssists: 0, itemPower: 0, weapon: null });

/**
 * Per player of one page of kills: damage done to the players who died, kills helped with (assists)
 * and kills helped by healing, and the build they were seen in (weapon, item power). Albion's
 * healing number per kill covers the whole time before it, so overlapping kills count it again and
 * again: it is not summed, only whether there was any.
 */
export function fighterStatsOf(rawEvents) {
  const stats = {};
  const seen = (p) => {
    if (!p?.Id) return null;
    const s = (stats[p.Id] ??= emptyStats());
    s.itemPower = Math.max(s.itemPower, Math.round(num(p.AverageItemPower)));
    if (p.Equipment?.MainHand?.Type) s.weapon = { type: String(p.Equipment.MainHand.Type), quality: num(p.Equipment.MainHand.Quality) || 1 };
    return s;
  };
  for (const e of Array.isArray(rawEvents) ? rawEvents : []) {
    seen(e?.Killer);
    seen(e?.Victim);
    for (const p of Array.isArray(e?.Participants) ? e.Participants : []) {
      const s = seen(p);
      if (!s) continue;
      s.damage += Math.round(num(p.DamageDone));
      if (p.Id !== e.Killer?.Id) s.assists++;
      if (num(p.SupportHealingDone) > 0) s.healAssists++;
    }
  }
  return stats;
}

/** Adds one page's fighter stats to the running totals. */
function addStats(total, page) {
  for (const [id, s] of Object.entries(page)) {
    const t = (total[id] ??= emptyStats());
    t.damage += s.damage;
    t.assists += s.assists;
    t.healAssists += s.healAssists;
    t.itemPower = Math.max(t.itemPower, s.itemPower);
    t.weapon = s.weapon ?? t.weapon;
  }
  return total;
}

/**
 * One page of a fight's kills, cut down, with the fighter stats of each kill (by kill id: the pages
 * of a running fight can shift, a kill on two pages must count once). A failed page is not remembered.
 */
function getBattlePage(region, battleId, page) {
  return remembered(`battlepage:${region}:${battleId}:${page}`, async () => {
    const raw = await fetchJson(`${HOSTS[region]}/events/battle/${battleId}?offset=${page * BATTLE_PAGE}&limit=${BATTLE_PAGE}`);
    const statsByKill = {};
    for (const e of Array.isArray(raw) ? raw : []) if (e?.EventId) statsByKill[e.EventId] = fighterStatsOf([e]);
    return { events: parseEvents(raw), statsByKill };
  });
}

/**
 * Everything for a battle report: the fight's totals, every kill and every fighter's damage and
 * healing. `complete` is false when a page of kills did not load or the fight has more than
 * BATTLE_PAGES_MAX pages.
 */
export async function getBattleReport(region, battleId) {
  const started = Date.now();
  const battle = await remembered(`battleinfo:${region}:${battleId}`, async () => parseBattle(await fetchJson(`${HOSTS[region]}/battles/${battleId}`)));
  const wanted = Math.max(1, Math.ceil(battle.kills / BATTLE_PAGE));
  const pages = Math.min(wanted, BATTLE_PAGES_MAX);
  let complete = wanted <= BATTLE_PAGES_MAX;
  const loaded = [];
  for (let first = 0; first < pages; first += BATTLE_PAGES_AT_ONCE) {
    if (Date.now() - started > PAGES_BUDGET_MS) {
      complete = false;
      break;
    }
    const batch = Array.from({ length: Math.min(BATTLE_PAGES_AT_ONCE, pages - first) }, (_, i) =>
      getBattlePage(region, battleId, first + i).catch(() => {
        complete = false;
        return { events: [], statsByKill: {} };
      })
    );
    loaded.push(...(await Promise.all(batch)));
  }
  const events = new Map();
  for (const page of loaded) for (const e of page.events) events.set(e.id, e);
  // a fight a few minutes old may have its kills listed before Albion has them ready
  if (battle.kills > 0 && !events.size) complete = false;
  const stats = {};
  const counted = new Set();
  for (const page of loaded) {
    for (const [killId, perKill] of Object.entries(page.statsByKill)) {
      if (counted.has(killId)) continue;
      counted.add(killId);
      addStats(stats, perKill);
    }
  }
  return { battle, events: [...events.values()], stats, complete };
}

/** The guild's most recent fights, newest first (one page of 50). */
export async function getBattles(region, id, offset = 0) {
  return remembered(`battles:${region}:${id}:${offset}`, async () =>
    parseBattles(await fetchJson(`${HOSTS[region]}/battles?limit=50&offset=${offset}&sort=recent&guildId=${id}`), id)
  );
}
