// Battle trophies: the best kills of the character a player linked, read from Albion's killboard.
//   GET  trophies        the player's character and kills; `due` when the killboard may be asked again (`next`: in how many ms),
//                        ?fresh=1 asks it
//   GET  fighter-find    ?name: the character on every server, to pick the right one from (open)
//   POST fighter-link    { region, name, who? }: `who` is what our Windows program says about the character
//                        standing on its island, see shortCode(). It is optional: with it the link is
//                        checked, and a checked link takes a character over from an account that did not
//                        check it. No proof against a forged message, so a
//                        checked one stays while its player keeps coming here (HELD_MS)
//   POST fighter-verify  { region, who }: checks the link later, once the game is connected
//   POST fighter-unlink  { region }
//   GET  kills-top       ?region&range=week|all: the best kills of everybody, up to three each, the same for
//                        all (CDN)
//   GET  kills-run       Vercel Cron (CRON_SECRET), every 6 hours: characters not asked for a day; it also notes the
//                        ranking of the day (noteDays, islandsStore.js) and reminds of forgotten regears (remindRegears, regearDo.js)
// With every answer the character's whole kill fame is noted for the day: the history of the page.
// Kept cheap on purpose: one killboard request gives the best and the newest kills of a week, asked
// at most every 10 minutes (every minute until it answered once) and only while the player is here, else once a day; at most KEEP kills stay.
// deps { store (trophiesStore.js), userFromToken, now, cronSecret, findPlayer(region, name),
//        playerFame(region, id), killFame(region, id), noteDays?, remindRegears?, topKills(region, id, range), values(region, ids), limiter?, findLimiter? }
import { createHash } from "node:crypto";
import { unitValue } from "./itemValue.js";
import { REGIONS, isRegionId } from "./regions.js";

/** Trophies kept per character. */
export const KEEP = 24;
const AGAIN_MS = 10 * 60_000;
/** A character whose kills never came yet (the killboard did not answer) is asked for sooner. */
const FIRST_AGAIN_MS = 60_000;
const DAY_MS = 86_400_000;
const RUN_AFTER_MS = 20 * 3600_000;
/** The job leaves out characters whose player was not here for this long; opening the page brings them back. */
const RUN_SEEN_MS = 30 * DAY_MS;
/** A confirmed character is free for another account that confirms it once its player was not here for this long. */
const HELD_MS = 14 * DAY_MS;
const RUN_MAX = 300;
const RUN_AT_ONCE = 6;
/** The job starts no new character after this long (the function ends at 60 s). */
const RUN_BUDGET_MS = 35_000;
/** The ranking: its length, how many of them one player may hold, and the rows read to fill it. */
const TOP_MAX = 50;
const TOP_EACH = 3;
const TOP_READ = 136;
/** This many always fill it: a character has at most KEEP kills, TOP_EACH of them count. */
const TOP_READ_MAX = Math.ceil(TOP_MAX / TOP_EACH) * KEEP;
/** Short: somebody who just linked a character looks for it there. */
const TOP_CACHE_S = 60;
const NAME = /^[A-Za-z0-9]{2,20}$/;

const fail = (status, error) => ({ status, body: { error }, maxAge: 0 });
const ok = (body, maxAge = 0) => ({ status: 200, body, maxAge });

/** How our Windows program calls a character without telling its name (reader/Island.cs ShortCode). */
export const shortCode = (name) => createHash("sha256").update(`bmr-island-reader:${name}`).digest("hex").slice(0, 12);

/** The killboard's weeks start on Monday, 00:00 UTC. */
const weekOf = (ms) => Math.floor((ms - 4 * DAY_MS) / (7 * DAY_MS));
/** What to ask for so that nothing since the last answer is missed. */
export function rangesFor(checkedAt, now) {
  // a kill late on Sunday may be there only on Monday: the first day of a week still asks for the last one
  const weeks = checkedAt ? weekOf(now) - weekOf(Date.parse(checkedAt) - DAY_MS) : Infinity;
  if (weeks <= 0) return ["week"];
  return weeks === 1 ? ["week", "lastWeek"] : ["week", "lastWeek", "month", "lastMonth"];
}

const killView = (row, fighter) => ({
  eid: Number(row.event_id),
  at: Date.parse(row.at),
  fame: Number(row.fame),
  worth: Number(row.worth),
  killer: { n: fighter.name, ...row.data.killer, ...(fighter.verified_at && { sure: true }) },
  victim: row.data.victim,
  gear: row.data.gear,
  group: row.data.group
});
/** What the page draws a player's round picture from (core/avatar.js), or null while nothing is known. */
export const lookOf = (row) => (row.avatar ? { a: row.avatar, ...(row.ring && { r: row.ring }) } : null);
/** How long until the killboard may be asked for this character again. */
const waitFor = (fighter, now) => Math.max(0, Date.parse(fighter.tried_at) + (fighter.checked_at ? AGAIN_MS : FIRST_AGAIN_MS) - now);
const answerFor = (fighter, rows, now, days = []) =>
  fighter
    ? {
        fighter: { name: fighter.name, ...(lookOf(fighter) && { look: lookOf(fighter) }), guild: fighter.guild, sure: !!fighter.verified_at, checked: fighter.checked_at && Date.parse(fighter.checked_at) },
        kills: rows.map((r) => killView(r, fighter)),
        days,
        due: !waitFor(fighter, now),
        next: waitFor(fighter, now)
      }
    : { fighter: null, kills: [], days: [], due: false };
/** The answer with what is stored of a character. */
async function stored(store, fighter, now) {
  if (!fighter) return ok(answerFor(null));
  const { region, player_id } = fighter;
  const [kills, days] = await Promise.all([store.kills(region, player_id), store.fameDays(region, player_id)]);
  return ok(answerFor(fighter, kills, now, days));
}

/** What visitors of an island see. */
export async function trophiesOf(store, userId, region) {
  const fighter = await store.fighterOf(userId, region);
  return fighter ? (await store.kills(region, fighter.player_id)).map((r) => killView(r, fighter)) : [];
}

/** What somebody wore, by slot. */
const setOf = (p) => Object.fromEntries(Object.entries(p.gear).map(([slot, g]) => [slot, g.type]));
const side = (p) => ({ g: p.guildName ?? "", ip: p.itemPower, set: setOf(p) });

/** Asks the killboard for a character's kills and keeps the best. Throws when it does not answer. */
async function refresh(fighter, { store, topKills, killFame, values, now }) {
  const { region, player_id } = fighter;
  const at = now();
  const had = await store.kills(region, player_id);
  // kills from before both sets were kept get them now, from the lists of the last two months
  const bare = had.filter((k) => !k.data.killer.set);
  const lists = await Promise.all(rangesFor(bare.length || fighter.avatar === null ? null : fighter.checked_at, at.getTime()).map((range) => topKills(region, player_id, range)));
  const events = new Map(lists.flat().filter((e) => e.killer.id === player_id && e.fame > 0).map((e) => [e.id, e]));
  const known = new Set(had.map((k) => Number(k.event_id)));
  // the best KEEP of old and new; only the new ones among them need a price and a row
  const best = [...had.map((k) => ({ id: Number(k.event_id), fame: Number(k.fame) })), ...[...events.values()].filter((e) => !known.has(e.id))].sort((a, b) => b.fame - a.fame).slice(0, KEEP);
  const fresh = best.flatMap((k) => (known.has(k.id) ? [] : [k]));
  if (fresh.length) {
    const pieces = fresh.flatMap((e) => Object.values(e.victim.gear).map((g) => g.type));
    const { table } = await values(region, pieces).catch(() => ({ table: new Map() }));
    await store.addKills(
      fresh.map((e) => {
        const gear = Object.values(e.victim.gear);
        return {
          region,
          event_id: e.id,
          player_id,
          at: new Date(/Z$/i.test(e.time) ? e.time : `${e.time}Z`).toISOString(),
          fame: e.fame,
          worth: Math.round(gear.reduce((sum, g) => sum + unitValue(table, g.type, g.quality) * g.count, 0)),
          data: { killer: { ...side(e.killer), w: e.killer.gear.MainHand?.type ?? "" }, victim: { n: e.victim.name, ...side(e.victim) }, gear: gear.map((g) => g.type), group: e.participants }
        };
      })
    );
    const stay = new Set(best.map((k) => k.id));
    const gone = [...known].filter((id) => !stay.has(id));
    if (gone.length) await store.removeKills(region, gone);
  }
  await Promise.all(
    bare.map((k) => {
      const e = events.get(Number(k.event_id));
      const { killer, victim } = k.data;
      return store.changeKill(region, k.event_id, { ...k.data, killer: { ...killer, set: e ? setOf(e.killer) : {} }, victim: { ...victim, set: e ? setOf(e.victim) : {} } });
    })
  );
  // the killboard sometimes serves an old page: the number only ever grows
  const fame = await killFame(region, player_id).catch(() => 0);
  if (fame && fame >= ((await store.fameDays(region, player_id)).at(-1)?.f ?? 0)) await store.noteFame({ region, player_id, day: at.toISOString().slice(0, 10), fame });
  const latest = [...events.values()].sort((a, b) => b.id - a.id)[0];
  const change = { checked_at: at.toISOString(), ...(latest && { guild: latest.killer.guildName ?? "" }) };
  await store.changeFighter(fighter, change);
  const look = { avatar: latest?.look?.avatar || fighter.avatar || "", ring: latest?.look?.avatar ? latest.look.ring : fighter.ring || "" };
  if (look.avatar !== fighter.avatar || look.ring !== fighter.ring) await store.changeLook(fighter, look);
  return { ...fighter, ...change, ...look };
}

/** One request at a time per character: only who moves `tried_at` asks. */
async function claim(fighter, deps, more = {}) {
  const change = { tried_at: deps.now().toISOString(), ...more };
  return (await deps.store.claimFighter(fighter, change)) ? { ...fighter, ...change } : null;
}

/** The daily pass over the characters nobody looked at. */
export async function runKills(deps) {
  const started = deps.now().getTime();
  const list = await deps.store.waitingFighters(new Date(started - RUN_AFTER_MS).toISOString(), new Date(started - RUN_SEEN_MS).toISOString(), RUN_MAX);
  const result = { waiting: list.length, checked: 0, failed: 0 };
  for (let i = 0; i < list.length && deps.now().getTime() - started < RUN_BUDGET_MS; i += RUN_AT_ONCE)
    await Promise.all(
      list.slice(i, i + RUN_AT_ONCE).map(async (fighter) => {
        try {
          const mine = await claim(fighter, deps);
          if (!mine) return;
          await refresh(mine, deps);
          result.checked += 1;
        } catch {
          result.failed += 1;
        }
      })
    );
  return result;
}

const DOWN = "Albion's killboard is not answering right now. Try again in a few minutes.";

const ACTIONS = {
  async trophies({ user, region, query, deps }) {
    const { store } = deps;
    const now = deps.now().getTime();
    let fighter = await store.fighterOf(user.id, region);
    if (fighter && query.fresh && !waitFor(fighter, now)) {
      const mine = await claim(fighter, deps, { seen_at: new Date(now).toISOString() });
      if (mine) fighter = await refresh(mine, deps).catch(() => mine);
    }
    return stored(store, fighter, now);
  },

  async "fighter-link"({ user, region, body, deps }) {
    const { store, findPlayer } = deps;
    const name = String(body.name ?? "").trim();
    if (!NAME.test(name)) return fail(400, "Enter the name of your character as it is in game.");
    let found;
    try {
      found = await findPlayer(region, name);
    } catch {
      return fail(502, DOWN);
    }
    if (!found) return fail(404, `Albion's killboard does not know ${name} on this server. A new character shows up there after its first kill or death.`);
    const sure = shortCode(found.name) === body.who;
    const had = await store.fighterBy(region, found.id);
    const own = had?.user_id === user.id;
    const held = had?.verified_at && deps.now().getTime() - Date.parse(had.seen_at) < HELD_MS;
    if (held && !own) return fail(409, `${found.name} is linked to another account and confirmed with the game there. If it is yours, tell us on Discord.`);
    if (had && !own && !sure) return fail(409, `${found.name} is linked to another account. Is it yours? Connect the game and step onto your island with ${found.name}, then try again.`);
    const at = deps.now().toISOString();
    await store.linkFighter({ user_id: user.id, region, player_id: found.id, name: found.name, guild: found.guildName ?? "", linked_at: at, tried_at: at, seen_at: at, verified_at: sure ? at : own ? had.verified_at : null });
    let fighter = await store.fighterOf(user.id, region);
    fighter = await refresh(fighter, deps).catch(() => fighter);
    return stored(store, fighter, deps.now().getTime());
  },

  async "fighter-verify"({ user, region, body, deps: { store, now } }) {
    const fighter = await store.fighterOf(user.id, region);
    if (!fighter) return fail(404, "No character is linked.");
    const sure = !!fighter.verified_at || shortCode(fighter.name) === body.who;
    if (sure && !fighter.verified_at) await store.changeFighter(fighter, { verified_at: now().toISOString() });
    return ok({ sure });
  },

  async "fighter-unlink"({ user, region, deps: { store } }) {
    await store.unlinkFighter(user.id, region);
    return ok(answerFor(null));
  },

  async "kills-top"({ region, query, deps: { store, now } }) {
    const week = query.range !== "all";
    const since = week ? new Date(now().getTime() - 7 * DAY_MS).toISOString() : null;
    const held = new Map();
    const top = [];
    for (let from = 0; top.length < TOP_MAX && from < TOP_READ_MAX; from += TOP_READ) {
      const rows = await store.bestKills(region, since, from, TOP_READ);
      for (const r of rows) {
        const n = (held.get(r.player_id) ?? 0) + 1;
        held.set(r.player_id, n);
        if (n <= TOP_EACH) top.push(r);
      }
      if (rows.length < TOP_READ) break;
    }
    return ok({ rows: top.slice(0, TOP_MAX).map((r) => ({ ...killView(r, r.fighter), ...(r.island && { isle: r.island }) })) }, TOP_CACHE_S);
  }
};
const OPEN = new Set(["kills-top"]);

/** The same name can be a different player on every server: guild and fame show which one it is. */
async function findEverywhere(name, { findPlayer, playerFame }) {
  const answers = await Promise.all(
    REGIONS.map(async ({ id: region }) => {
      try {
        const p = await findPlayer(region, name);
        return p && { region, name: p.name, guild: p.guildName ?? "", fame: await playerFame(region, p.id).catch(() => null) };
      } catch {
        return { region, down: true };
      }
    })
  );
  return { found: answers.filter((a) => a && !a.down), down: answers.filter((a) => a?.down).map((a) => a.region) };
}

export const isTrophyAction = (action) => action === "kills-run" || action === "fighter-find" || Object.hasOwn(ACTIONS, action);

export async function handleTrophies(action, req, deps) {
  try {
    if (!deps.store) return fail(503, "Battle trophies are not available right now.");
    if (action === "kills-run") {
      if (!deps.cronSecret || req.token !== deps.cronSecret) return fail(401, "not allowed");
      const noted = await Promise.resolve(deps.noteDays?.()).then(() => true, (error) => (console.error("islands history", error), false));
      const regears = await Promise.resolve(deps.remindRegears?.()).catch((error) => (console.error("regear reminders", error), null));
      return ok({ ...(await runKills(deps)), noted, ...(regears != null && { regears }) });
    }
    if (action === "fighter-find") {
      if (req.method !== "GET") return fail(405, "GET only");
      const name = String(req.query?.name ?? "").trim();
      if (!NAME.test(name)) return fail(400, "Enter the name of your character as it is in game.");
      if (deps.findLimiter && !deps.findLimiter.take(req.client)) return fail(429, "Too many tries. Wait a few minutes and try again.");
      return ok(await findEverywhere(name, deps));
    }
    if (!isTrophyAction(action)) return fail(404, "unknown action");
    const method = action.startsWith("fighter-") ? "POST" : "GET";
    if (req.method !== method) return fail(405, `${method} only`);
    const query = req.query ?? {};
    const body = req.body !== null && typeof req.body === "object" ? req.body : {};
    const { region } = method === "POST" ? body : query;
    if (!isRegionId(region)) return fail(400, "Unknown server.");
    if (OPEN.has(action)) return await ACTIONS[action]({ region, query, deps });
    const user = req.token ? await deps.userFromToken(req.token) : null;
    if (!user) return fail(401, "Sign in to collect battle trophies.");
    if (action === "fighter-link" && deps.limiter && !deps.limiter.take(user.id)) return fail(429, "Too many tries. Wait a few minutes and try again.");
    return await ACTIONS[action]({ user, region, query, body, deps });
  } catch (error) {
    console.error(`islands ${action}`, error);
    return fail(500, "Something went wrong, try again.");
  }
}
