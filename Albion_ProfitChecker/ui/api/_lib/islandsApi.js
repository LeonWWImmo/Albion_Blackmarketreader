// /api/islands/<action>: what the Islands tool keeps on the server. A player's plan (with their
// account), the ranking by what is stored on them, islands open to visitors, and the guild islands.
// handleIslands(action, request, deps) returns { status, body, maxAge } and never throws.
//   request  { method, query, body, token, client }
//   deps     { store (islandsStore.js | islandsMemoryStore.js), userFromToken, now,
//              valueOf(region, plan) -> silver | null (storedValue.js), trophiesOf(userId, region) (trophies.js),
//              looksOf?(userIds, region) -> Map(userId -> avatar and ring) (trophiesStore.js),
//              itemList(), closeChannel?(guildId) (guildChannel.js), regear? (regearDo.js), limiter?, writeLimiter?, killLimiter? }
import { randomBytes } from "node:crypto";
import { CITY_NAMES } from "./islandData.js";
import { cleanGuildDoc, publicPlan } from "./islandPlan.js";
import { splitsFor } from "./lootSplits.js";
import { isRegionId } from "./regions.js";
import { changeGuild, deathsOf, doRegear, fightOf, isLead, killOf, tellSaved } from "./regearDo.js";
import { Refused, forgetMember, freshDoc, inChest, isMine, need, readKill } from "./regears.js";
import { doSplit } from "./splitDo.js";

const LOOKS = new Set(["private", "guild", "public"]);
const RANKING_MAX = 100;
const NEAR_MAX = 5;
/** The ranking compares with this many days ago. */
const BACK_DAYS = new Set([1, 7, 30]);
const DAY_MS = 86_400_000;
const dayOf = (ms) => new Date(ms).toISOString().slice(0, 10);
/** Answers that are the same for everybody and how long the CDN keeps them, in seconds. */
const CACHE_S = { history: 600, near: 900, items: 43200, kill: 3600 };
const NAME_MAX = 24;
const MEMBERS_MAX = 300;
const PLAN_MAX_BYTES = 1_000_000;
const DOC_MAX_BYTES = 2_000_000;
const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;

// eslint-disable-next-line no-control-regex
const name = (value, max = NAME_MAX) => (typeof value === "string" ? value.replace(/[\u0000-\u001f\u007f\u200b-\u200f\u202a-\u202e]/g, "").replace(/\s+/g, " ").trim().slice(0, max) : "");
const newCode = () => randomBytes(9).toString("base64url");

/** The avatars are only there to look at: without them the rest still answers. */
const looksOf = (deps, userIds, region) => Promise.resolve(deps.looksOf?.(userIds, region)).then((looks) => looks ?? new Map(), () => new Map());
/** An answer's part with somebody's avatar, when it is known. */
const lookPart = (looks, userId) => (looks.has(userId) ? { look: looks.get(userId) } : {});

/** A member gets their own regears whole; of the others' only what the chests and the list to craft and buy need. Of a loot split only their own part. */
function forMember(data, { user_id, name: called }) {
  if (!data?.rg) return data;
  const mine = (r) => isMine(r, { id: user_id, name: called });
  const others = ({ id, w, u, r, p, h, j, at, ot, rt, st, by }) => ({ id, w, ...(u && { u }), r, p, ...(h && { h, j }), at, ...(ot && { ot }), ...(rt && { rt }), st, ...(by && { by }) });
  const { ev: _, ...rest } = data;
  return { ...rest, ...(data.ls && { ls: splitsFor(data.ls, { id: user_id, name: called }) }), rg: data.rg.flatMap((r) => (mine(r) ? [r] : r.st === "ok" || inChest(r) ? [others(r)] : [])) };
}
/** The guild island as one member sees it. */
async function guildAnswer(found, userId, deps) {
  if (!found) return { info: null, doc: null, v: 0 };
  const { guild, members } = found;
  const { role } = members.find((m) => m.user_id === userId);
  const looks = await looksOf(deps, members.map((m) => m.user_id), guild.region);
  const order = { leader: 0, officer: 1, member: 2 };
  return {
    info: {
      id: guild.id,
      me: userId,
      name: guild.name,
      city: guild.city,
      role,
      members: members.map((m) => ({ id: m.user_id, name: m.name, role: m.role, ...lookPart(looks, m.user_id) })).sort((a, b) => order[a.role] - order[b.role] || a.name.localeCompare(b.name)),
      ...(isLead(role) && { code: guild.code })
    },
    doc: isLead(role) ? guild.data : forMember(guild.data, members.find((m) => m.user_id === userId)),
    v: guild.v
  };
}

/** The island with the most on it, or null. */
const fullest = (islands) => islands.reduce((a, b) => (a && a.farm.filter(Boolean).length >= b.farm.filter(Boolean).length ? a : b), null);

const GET = {
  /** `have`: when the plan the browser holds was saved; that one is not sent again. */
  async mine({ user, region, query, deps }) {
    const { store } = deps;
    const [row, found] = await Promise.all([store.getIsland(user.id, region, +query.have || 0), store.guildOf(user.id, region, { plan: true })]);
    return { saved: row && { at: Date.parse(row.updated_at), ...(row.data && { data: row.data }) }, guild: await guildAnswer(found, user.id, deps) };
  },

  /** `days`: how far back to compare; `since` is the day that was found, `was` and `v0` the place and total then. */
  async ranking({ user, region, query, deps }) {
    const { store, now } = deps;
    const found = user ? await store.guildOf(user.id, region) : null;
    const mates = new Set(found?.members.map((m) => m.user_id));
    const guildOnly = query.scope === "guild";
    if (guildOnly && !found) return { rows: [] };
    const rows = await store.ranking(region, RANKING_MAX, guildOnly ? [...mates] : null);
    const listed = rows.map((row, i) => ({ row, r: i + 1 }));
    // the player's own place, also behind the last one listed
    if (user && !guildOnly && !rows.some((row) => row.user_id === user.id)) {
      const own = await store.ownRank(user.id, region);
      if (own) listed.push({ row: own.row, r: own.rank });
    }
    const back = BACK_DAYS.has(+query.days) ? +query.days : 7;
    const today = now().getTime();
    const [guilds, looks, stood] = await Promise.all([
      store.guildNames(listed.map((x) => x.row.user_id), region),
      looksOf(deps, listed.map((x) => x.row.user_id), region),
      store.stoodAt(listed.map((x) => x.row.id), dayOf(today - back * DAY_MS), dayOf(today))
    ]);
    const then = new Map(stood?.rows.map((x) => [x.id, x]));
    // among guild mates the place is counted anew, then like now
    const place = ({ v, r }) => (guildOnly ? 1 + stood.rows.filter((x) => x.v > v).length : r);
    return {
      since: stood?.day ?? null,
      rows: listed.map(({ row, r }) => ({
        id: row.id,
        r,
        n: row.name || "Unnamed player",
        g: guilds.get(row.user_id) ?? "",
        v: row.value,
        ...lookPart(looks, row.user_id),
        ...(then.has(row.id) && { was: place(then.get(row.id)), v0: then.get(row.id).v }),
        open: row.look === "public" || (row.look === "guild" && mates.has(row.user_id)),
        me: row.user_id === user?.id
      }))
    };
  },

  /** How one player of the ranking did, day by day: { days: [{ d, v, r }] }, only what the ranking showed on that day. */
  async history({ query, deps: { store } }) {
    need(UUID.test(query.id ?? ""), 400, "This link is not complete.");
    return { days: await store.daysOf(query.id) };
  },

  /** The most valuable islands everybody may visit: the isles around a player's own. The same for all, so the CDN keeps it. */
  async near({ region, deps }) {
    const { store } = deps;
    const rows = (await store.ranking(region, RANKING_MAX)).filter((r) => r.look === "public" && r.name).slice(0, NEAR_MAX);
    const [looks, plans] = await Promise.all([looksOf(deps, rows.map((r) => r.user_id), region), Promise.all(rows.map((r) => store.islandById(r.id)))]);
    return { rows: rows.map((r, i) => ({ id: r.id, n: r.name, v: r.value, ...lookPart(looks, r.user_id), isl: fullest(publicPlan(plans[i]?.data)) })) };
  },

  /** The game's items by number, for what our Windows program finds in a chest. */
  async items({ deps: { itemList } }) {
    return { list: await itemList() };
  },

  async island({ user, query, deps: { store, trophiesOf } }) {
    need(UUID.test(query.id ?? ""), 400, "This link is not complete.");
    const row = await store.islandById(query.id);
    need(row, 404, "This island does not exist any more.");
    const own = row.user_id === user?.id;
    if (!own && row.look !== "public") {
      const found = row.look === "guild" && user ? await store.guildOf(user.id, row.region) : null;
      need(found?.members.some((m) => m.user_id === row.user_id), 403, row.look === "guild" ? "Only members of this player's guild island can visit." : "This island is private.");
    }
    const islands = publicPlan(row.data);
    need(islands.length, 404, "Nothing is planned on this island yet.");
    // the one drawn around the player's own island is the one they step on
    islands.sort((a, b) => (b === fullest(islands)) - (a === fullest(islands)));
    return { n: row.name || "Unnamed player", islands, hall: await trophiesOf(row.user_id, row.region).catch(() => []) };
  },

  /** `have`: the version the browser holds; the plan is not sent again then. */
  async guild({ user, region, query, deps }) {
    const { store } = deps;
    if (+query.have) {
      const found = await store.guildOf(user.id, region);
      if (found?.guild.v === +query.have) return { same: true };
    }
    return guildAnswer(await store.guildOf(user.id, region, { plan: true }), user.id, deps);
  },

  /** One kill in every detail, what both sides wore; it never changes, so the CDN keeps it. */
  async kill({ region, query, deps }) {
    need(deps.regear, 503, "Regears are not available right now.");
    const { e } = readKill(query.e, region);
    need(e, 400, "Pick a kill first.");
    return killOf(region, e, deps);
  },

  /** The guild's deaths in one fight, for an officer who gives regears for all of them. */
  async fight({ user, region, query, deps }) {
    need(deps.regear, 503, "Regears are not available right now.");
    const found = await deps.store.guildOf(user.id, region, { plan: true });
    need(found, 404, "You are not on a guild island any more.");
    need(isLead(found.members.find((m) => m.user_id === user.id).role), 403, "Only leaders and officers can do this.");
    need(/^[1-9]\d{0,14}$/.test(query.battle ?? ""), 400, "Pick a fight first.");
    if (deps.killLimiter) need(deps.killLimiter.take(user.id), 429, "Too many looks at the killboard. Wait a few minutes and try again.");
    return fightOf(found.guild, +query.battle, deps);
  },

  /** The member's last deaths on the killboard, to ask for a regear; `kill`: the one of a pasted link. */
  async deaths({ user, region, query, deps }) {
    need(deps.regear, 503, "Regears are not available right now.");
    if (deps.killLimiter) need(deps.killLimiter.take(user.id), 429, "Too many looks at the killboard. Wait a few minutes and try again.");
    const found = await deps.store.guildOf(user.id, region, { plan: true });
    need(found, 404, "You are not on a guild island any more.");
    const { e: event, other } = readKill(query.kill, region);
    need(!query.kill || event, 400, "This is not a link to a kill on Albion's killboard.");
    need(!other, 400, "This kill is on another server than your guild island.");
    return deathsOf(found.members.find((m) => m.user_id === user.id), found.guild, deps, { fresh: !!query.fresh, event: event || null });
  }
};

const POST = {
  /** `base`: when the plan this one was made from was saved. A newer one is not overwritten: 409, the player picks. */
  async save({ user, region, body, deps: { store, now, valueOf } }) {
    const { data } = body;
    need(data && typeof data === "object" && !Array.isArray(data), 400, "No plan sent.");
    need(JSON.stringify(data).length <= PLAN_MAX_BYTES, 413, "This plan is too big to keep with your account.");
    const value = await valueOf(region, data);
    const at = now().toISOString();
    const row = {
      user_id: user.id,
      region,
      name: name(body.name),
      look: LOOKS.has(body.look) ? body.look : "private",
      data,
      updated_at: at,
      // without prices right now the value stays as it was
      ...(value !== null && { value })
    };
    need(await store.saveIsland(row, +body.base || 0), 409, "Your islands were changed somewhere else in the meantime.");
    return { at: Date.parse(at) };
  },

  async "guild-save"({ user, region, body, deps }) {
    const { store } = deps;
    const found = await store.guildOf(user.id, region);
    need(found, 404, "You are not on a guild island any more.");
    need(isLead(found.members.find((m) => m.user_id === user.id).role), 403, "Only leaders and officers can change this.");
    const doc = cleanGuildDoc(body.data);
    need(doc, 400, "No plan sent.");
    need(JSON.stringify(doc).length <= DOC_MAX_BYTES, 413, "The guild island is full. Remove old chests first.");
    // regears with a message on Discord: what this save changes about them is written there too
    const before = deps.regear ? (await store.guildById(found.guild.id, { plan: true }))?.guild : null;
    const v = await store.saveGuildDoc(found.guild.id, body.v, doc);
    if (v === null) throw new Refused(409, "Somebody else saved in between.", { now: await guildAnswer(await store.guildOf(user.id, region, { plan: true }), user.id, deps) });
    if (before?.v === body.v) await tellSaved({ guild: { ...before, data: { ...freshDoc(), ...doc } }, members: found.members }, before.data ?? {}, user.id, deps).catch((error) => console.error("regears not told", error));
    return { v };
  },

  async "guild-do"(ctx) {
    const { user, region, body, deps } = ctx;
    need(Object.hasOwn(GUILD, body.action ?? ""), 400, "Unknown action.");
    const { store } = deps;
    const found = await store.guildOf(user.id, region);
    const starts = body.action === "create" || body.action === "join";
    need(starts || found, 404, "You are not on a guild island any more.");
    need(!starts || !found, 409, "You are on a guild island already. Leave it first.");
    const me = found?.members.find((m) => m.user_id === user.id);
    const did = await GUILD[body.action]({ ...ctx, store, guild: found?.guild, members: found?.members, me });
    return { ...(await guildAnswer(await store.guildOf(user.id, region, { plan: true }), user.id, deps)), ...(did && { did }) };
  }
};

const LEADER_ONLY = "Only the leader can do this.";
/** What somebody who left had open on the list goes; that they are gone counts without it. */
const forget = (store, guildId, userId) => changeGuild(store, guildId, (doc) => forgetMember(doc, userId)).catch((error) => console.warn("islands forget", error?.message));
const GUILD = {
  async create({ store, user, region, body }) {
    const me = name(body.me);
    const title = name(body.name, 32);
    need(me, 400, "Enter your name in game first.");
    need(title, 400, "Give the guild island a name.");
    // the game has no guild islands in Brecilien
    need(CITY_NAMES.includes(body.city) && body.city !== "Brecilien", 400, "Pick a city.");
    need(await store.createGuild({ region, name: title, city: body.city, code: newCode() }, { user_id: user.id, name: me }), 409, "You are on a guild island already. Leave it first.");
  },
  async join({ store, user, region, body }) {
    const me = name(body.me);
    need(me, 400, "Enter your name in game first.");
    const guild = await store.guildByCode(name(body.code, 40));
    need(guild, 404, "This invite does not work any more. Ask for a new one.");
    need(guild.region === region, 409, "This guild island is on another server. Switch the server at the top first.");
    const { members } = await store.guildById(guild.id);
    need(members.length < MEMBERS_MAX, 409, "This guild island is full.");
    // regears and loot go by name for who joins later: a name is there once
    need(!members.some((m) => m.name.toLowerCase() === me.toLowerCase()), 409, "Somebody on this guild island has this name already. If it is yours, ask the leader to remove the other one.");
    need(await store.addMember(guild, { user_id: user.id, name: me }), 409, "You are on a guild island already. Leave it first.");
  },
  async leave({ store, user, guild, me }) {
    need(me.role !== "leader", 409, "The leader cannot leave. Delete the guild island instead.");
    await store.removeMember(guild.id, user.id);
    await forget(store, guild.id, user.id);
  },
  async delete({ store, guild, me, deps }) {
    need(me.role === "leader", 403, LEADER_ONLY);
    await deps.closeChannel?.(guild.id); // first: without the guild nobody could delete it any more
    await store.deleteGuild(guild.id);
  },
  async kick({ store, guild, members, me, body }) {
    need(me.role === "leader", 403, LEADER_ONLY);
    const who = members.find((m) => m.user_id === body.user);
    need(who && who.role !== "leader", 404, "This member is not here any more.");
    await store.removeMember(guild.id, who.user_id);
    await forget(store, guild.id, who.user_id);
  },
  async role({ store, guild, members, me, body }) {
    need(me.role === "leader", 403, LEADER_ONLY);
    const who = members.find((m) => m.user_id === body.user);
    need(who && who.role !== "leader", 404, "This member is not here any more.");
    need(body.role === "officer" || body.role === "member", 400, "Unknown role.");
    await store.setRole(guild.id, who.user_id, body.role);
  },
  async code({ store, guild, me }) {
    need(isLead(me.role), 403, "Only leaders and officers can change this.");
    await store.setCode(guild.id, newCode());
  },
  /** Everything about regears: `do` names it, see regearDo.js. The answer says who was reached (`did`). */
  async regear({ guild, me, body, deps }) {
    need(deps.regear, 503, "Regears are not available right now.");
    return doRegear(String(body.do ?? ""), body, { guild, member: me }, deps);
  },
  /** Everything about loot splits, see splitDo.js. */
  async split({ guild, me, body, deps }) {
    need(deps.regear, 503, "Loot splits are not available right now.");
    return doSplit(String(body.do ?? ""), body, { guild, member: me }, deps);
  }
};

/** These work without an account; signed in, the answer knows who asks. */
const OPEN = new Set(["ranking", "history", "near", "items", "island", "kill"]);
const NO_REGION = new Set(["history", "island", "items"]);

export async function handleIslands(action, request, deps) {
  const answer = (status, body) => ({ status, body, maxAge: status === 200 ? CACHE_S[action] ?? 0 : 0 });
  const post = Object.hasOwn(POST, action);
  if (!post && !Object.hasOwn(GET, action)) return answer(404, { error: "Unknown islands action." });
  if (request.method !== (post ? "POST" : "GET")) return answer(405, { error: "Method not allowed" });
  if (deps.limiter && !deps.limiter.take(request.client)) return answer(429, { error: "Too many requests. Wait a minute and try again." });
  try {
    need(deps.store, 503, "Accounts are not available right now.");
    const query = request.query ?? {};
    const body = request.body && typeof request.body === "object" ? request.body : {};
    const region = (post ? body : query).region;
    need(NO_REGION.has(action) || isRegionId(region), 400, "Unknown server.");
    const user = request.token ? await deps.userFromToken(request.token) : null;
    need(user || OPEN.has(action), 401, "Sign in to keep your islands with your account.");
    if (post && deps.writeLimiter) need(deps.writeLimiter.take(user.id), 429, "That was a lot of changes. Wait a minute and try again.");
    return answer(200, await (post ? POST : GET)[action]({ user, region, query, body, deps }));
  } catch (error) {
    if (error instanceof Refused) return answer(error.status, { error: error.message, ...error.body });
    console.warn("islands api", action, error?.message ?? error);
    return answer(500, { error: "That did not work. Try again in a moment." });
  }
}
