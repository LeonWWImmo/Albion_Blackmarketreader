// The server's side of the guild's regears (the rules are in regears.js): reads a member's deaths from Albion's
// killboard, makes a change in the guild's plan, keeps the regear's message in the guild's Discord channel up to
// date and tells who has to know. The site (islandsApi.js) and the buttons on Discord (regearButtons.js) both
// come through here.
// deps.regear { channels (remindersStore.js) | null, fighterOf(userId, region), findPlayer, playerDeaths(region, id, { fresh }),
//               getKill(region, id), getBattleReport(region, id), itemKey(type), values(region, types), messages (webhookMessages), push?(device, message), postOwn(url, message) }
import { ITEM_KEY } from "./islandPlan.js";
import { itemType } from "./itemNames.js";
import { unitValue } from "./itemValue.js";
import { cardMessage, fightMessage, listMessage, playerMessage, waitingMessage } from "./regearCards.js";
import { COUNT_MAX, MANY_MAX, REGEAR_ACTIONS, Refused, SLOT_NAMES, freshDoc, inChest, isComplete, isLive, need, needsOf, readKill, slotOf } from "./regears.js";

const TRIES = 6;
const DAY_MS = 86_400_000;
/** A regear waits this long in its chest before its player is reminded, once. */
const FORGOTTEN_MS = 2 * DAY_MS;
const FORGOTTEN_MAX = 100;
/** Messages changed after one save; more at once would only run into Discord's limits. */
const CARDS_MAX = 10;
const DOWN = "Albion's killboard is not answering right now. Try again in a few minutes, or tell it by hand.";
const NAME = /^[A-Za-z0-9]{2,20}$/;

export const isLead = (role) => role === "leader" || role === "officer";
/** What somebody typed: one line, or a few with `lines`, nothing invisible. */
// eslint-disable-next-line no-control-regex
export const typed = (value, max) => (typeof value === "string" ? value.replace(/[\u0000-\u001f\u007f\u200b-\u200f\u202a-\u202e]/g, " ").replace(/\s+/g, " ").trim().slice(0, max) : "");

/** Changes the guild's plan with change(doc) and answers what it answered, with the guild as it is then. Another save in between: once more on the newer plan. */
export async function changeGuild(store, guildId, change) {
  for (let i = 0; i < TRIES; i++) {
    const found = await store.guildById(guildId, { plan: true });
    need(found, 404, "This guild island does not exist any more.");
    const { guild, members } = found;
    const doc = { ...freshDoc(), ...guild.data };
    const result = change(doc, members);
    if ((await store.saveGuildDoc(guild.id, guild.v, doc)) !== null) return { result, guild: { ...guild, data: doc }, members };
  }
  throw new Refused(409, "Somebody else is changing the list. Try again in a moment.");
}

// ---- the killboard

const timeOf = (e) => Date.parse(/Z$/i.test(e.time) ? e.time : `${e.time}Z`);
/** What a list of items is worth on the market; without prices everything is 0. */
const tableOf = (region, types, { values }) => (types.length ? values(region, types).then((x) => x.table, () => new Map()) : Promise.resolve(new Map()));
/** The gear of one side as pieces: [{ k, s, q, v? }]. */
const piecesOf = (gear, table, itemKey) =>
  Object.entries(gear).filter(([slot]) => slot in SLOT_NAMES).map(([s, g]) => {
    const v = Math.round(unitValue(table, g.type, g.quality) * g.count);
    return { k: itemKey(g.type), s, q: g.quality || 1, ...(g.count > 1 && { n: Math.min(g.count, COUNT_MAX) }), ...(v > 0 && { v }) };
  });
const sumOf = (pieces) => pieces.reduce((sum, p) => sum + (p.v ?? 0), 0);

/** A death as the guild sees it, without its pieces: see regears.js. */
function deathOf(e, worth, itemKey) {
  const { killer, victim } = e;
  const weapon = killer.gear.MainHand;
  return { e: e.id, t: timeOf(e), n: victim.name, by: killer.name, bg: killer.guildName ?? "", ip: victim.itemPower, v: worth, f: e.fame, c: e.participants, ...(e.battleId && { b: e.battleId }), ...(killer.itemPower && { kip: killer.itemPower }), ...(weapon && { kw: itemKey(weapon.type), kq: weapon.quality || 1 }) };
}
async function withPieces(region, events, from) {
  const table = await tableOf(region, events.flatMap((e) => Object.values(e.victim.gear).map((g) => g.type)), from);
  return events.map((e) => {
    const p = piecesOf(e.victim.gear, table, from.itemKey);
    return { d: deathOf(e, sumOf(p), from.itemKey), p };
  });
}
/** Says of each death whether it was asked for or dealt with already. */
function withState(list, data) {
  const asked = new Map((data?.rg ?? []).filter((r) => r.d).map((r) => [r.d.e, r.st]));
  const over = new Set(data?.ev ?? []);
  return list.map((x) => ({ ...x, ...((asked.has(x.d.e) || over.has(x.d.e)) && { st: asked.get(x.d.e) ?? "taken" }) }));
}
/** Errors of the killboard in words a player understands. */
async function fromBoard(ask) {
  try {
    return await ask();
  } catch (error) {
    if (error instanceof Refused) throw error;
    throw new Refused(502, DOWN);
  }
}

/** Everything about one kill, for both sides: what they wore, the bag that was lost and who helped. The same for everybody. */
export function killOf(region, event, deps) {
  const from = deps.regear;
  return fromBoard(async () => {
    const e = await from.getKill(region, event);
    need(e, 404, "The killboard has no kill with this number.");
    const bag = e.victim.inventory ?? [];
    const table = await tableOf(region, [...Object.values(e.victim.gear), ...Object.values(e.killer.gear), ...bag].map((g) => g.type), from);
    const side = (x) => ({ n: x.name, g: x.guildName ?? "", a: x.allianceName ?? "", ip: x.itemPower, p: piecesOf(x.gear, table, from.itemKey) });
    return {
      e: e.id,
      t: timeOf(e),
      v: side(e.victim),
      k: side(e.killer),
      bag: bag.map((g) => ({ k: from.itemKey(g.type), q: g.quality || 1, n: g.count, v: Math.round(unitValue(table, g.type, g.quality) * g.count) })).sort((a, b) => b.v - a.v),
      by: (e.helpers ?? []).map((h) => ({ n: h.name, g: h.guildName ?? "", ip: h.itemPower, d: h.damage, h: h.heal }))
    };
  });
}

/** The guild with the most players against ours in a fight. */
function enemyOf({ players }, guildId) {
  const ally = players.find((p) => p.guildId === guildId)?.allianceId;
  const count = new Map();
  for (const p of players) if (p.guildName && p.guildId !== guildId && !(ally && p.allianceId === ally)) count.set(p.guildName, (count.get(p.guildName) ?? 0) + 1);
  return [...count].sort((a, b) => b[1] - a[1])[0]?.[0] ?? "";
}
/** Our deaths in one fight, the worth most first: { enemy, deaths: [{ d, p, st? }], complete }. */
export function fightOf({ region, data }, battle, deps) {
  const from = deps.regear;
  const id = data?.g?.id;
  need(id, 409, "Connect your guild first, under Members.");
  return fromBoard(async () => {
    const report = await from.getBattleReport(region, battle);
    const deaths = await withPieces(region, report.events.filter((e) => e.victim.guildId === id), from);
    return { enemy: enemyOf(report.battle, id), deaths: withState(deaths, data).sort((a, b) => b.d.v - a.d.v), complete: report.complete };
  });
}
/** The character whose deaths count: the one linked with Battle trophies, else the one with the member's name. */
async function characterOf(member, region, { fighterOf, findPlayer }) {
  const linked = await fighterOf(member.user_id, region).catch(() => null);
  if (linked) return { id: linked.player_id, name: linked.name };
  return NAME.test(member.name) ? findPlayer(region, member.name) : null;
}
/** A member's last deaths: { name, deaths: [{ d, p, st? }] }; `st` when one was asked for already. */
export async function deathsOf(member, { region, data }, deps, { fresh = false, event = null } = {}) {
  const from = deps.regear;
  return fromBoard(async () => {
    const who = event ? null : await characterOf(member, region, from);
    if (!event && !who) return { name: "", deaths: [] };
    const events = event ? [await from.getKill(region, event)].filter(Boolean) : (await from.playerDeaths(region, who.id, { fresh })).slice(0, 10);
    need(!event || events.length, 404, "The killboard has no kill with this number. Check the link and the server.");
    return { name: who?.name ?? events[0].victim.name, deaths: withState(await withPieces(region, events, from), data) };
  });
}
// ---- telling people

const ownerOf = (r, members) => r.u ?? members.find((m) => m.name.toLowerCase() === r.w.toLowerCase())?.user_id ?? null;
/** The guild's Discord channel, null without one. */
export const channelFor = (channels, guildId) => (channels ? channels.findGuildChannel({ guild_id: guildId }).catch(() => null) : null);

/** Puts the message of a regear in the guild's channel, or changes the one there. `ping`: Discord accounts to call; a new message then, a changed one calls nobody. */
async function showCard({ guild, members }, r, channel, { store, regear: { messages, channels } }, { ping = [], anew = false } = {}) {
  if (!channel) return false;
  const card = cardMessage(guild, members, r, ping);
  if (r.m && !anew) {
    const { status } = await messages.edit(channel.webhook_url, r.m, card);
    if (status !== "gone") return status === "ok";
  }
  const { status, id } = await messages.send(channel.webhook_url, card);
  if (status === "gone") await channels.removeGuildChannel(channel.channel_id).catch(() => {});
  if (status !== "ok") return false;
  if (r.m) await messages.cut(channel.webhook_url, r.m);
  if (id)
    await changeGuild(store, guild.id, (doc) => {
      const now = doc.rg.find((x) => x.id === r.id);
      if (now) now.m = id;
    }).catch(() => {});
  return true;
}
const PUSH_AT_ONCE = 20;
/** Messages to somebody's browsers; how many arrived. */
export async function pushTo(userIds, message, { channels, push }) {
  if (!push || !channels || !userIds.length) return 0;
  let sent = 0;
  for (let i = 0; i < userIds.length; i += PUSH_AT_ONCE) {
    const devices = (await Promise.all(userIds.slice(i, i + PUSH_AT_ONCE).map((id) => channels.listDevices(id).catch(() => [])))).flat();
    const said = await Promise.all(devices.map((d) => push(d, message).catch(() => "failed")));
    sent += said.filter((x) => x === "ok").length;
  }
  return sent;
}

/** Changes the messages of many regears, as many as Discord takes at once. */
async function showCards(at, list, channel, deps) {
  for (const r of list.slice(0, CARDS_MAX)) await showCard(at, r, channel, deps);
}
/** The same answer went to many: one message in the channel for the ones that are ready, and every player's browser. */
async function tellMany(what, at, list, me, deps) {
  if (list.length === 1) return tell(what, at, list, me, deps);
  const { channels } = deps.regear;
  const { guild, members } = at;
  if (what === "ready") {
    const channel = await channelFor(channels, guild.id);
    const did = channel ? await postWaiting(at, list, channel, deps) : {};
    await pushAll(at, list, deps);
    await showCards(at, list.filter((r) => r.m), channel, deps);
    return did;
  }
  if (what === "no" || what === "yes") await pushAll(at, list, deps);
  await showCards(at, list.filter((r) => r.m), await channelFor(channels, guild.id), deps);
  return {};
}
const pushAll = ({ guild, members }, list, deps) =>
  Promise.all(list.map((r) => {
    const user = ownerOf(r, members);
    return pushTo(user ? [user] : [], { ...playerMessage(guild, r), url: `/islands?${r.st === "open" ? `regear=${r.id}` : "guild=hall"}&server=${guild.region}`, tag: `regear-${r.id}` }, deps.regear);
  }));

/**
 * Tells what happened to a regear. Answers how its player was reached when it lies in the chest: { ping: called by name in the
 * guild's channel, own: in their own channel, post: only written there, push: browsers }.
 */
async function tell(what, at, list, me, deps) {
  const { channels, postOwn } = deps.regear;
  const { guild, members } = at;
  const channel = await channelFor(channels, guild.id);
  const link = (r) => `/islands?${r.st === "open" ? `regear=${r.id}` : "guild=hall"}&server=${guild.region}`;
  if (what === "ask") {
    const [r] = list;
    const lead = members.filter((m) => isLead(m.role) && m.user_id !== me.id).map((m) => m.user_id);
    // ten deaths of one fight call the officers once
    const first = guild.data.rg.filter((x) => x.st === "asked").length === 1;
    const ping = first && channel ? [...(await channels.discordOf(lead)).values()] : [];
    const [posted] = await Promise.all([showCard(at, r, channel, deps, { ping }), first && pushTo(lead, { title: `${r.w} asks for a regear`, body: r.pl, url: link(r), tag: "regear-ask" }, deps.regear)]);
    return { post: posted };
  }
  if (what === "fight") {
    const { status } = channel ? await deps.regear.messages.send(channel.webhook_url, fightMessage(guild, list)) : {};
    await showCards(at, list.filter((r) => r.m), channel, deps);
    return { post: status === "ok" };
  }
  // a yes with a word for the player calls them, one without only changes the message in the channel
  if (what === "ready" || what === "ping" || what === "no" || (what === "yes" && list[0].say)) {
    const [r] = list;
    const user = ownerOf(r, members);
    const discord = user && channels ? (await channels.discordOf([user])).get(user) : null;
    const text = playerMessage(guild, r);
    const push = pushTo(user ? [user] : [], { ...text, url: link(r), tag: `regear-${r.id}` }, deps.regear);
    const post = await showCard(at, r, channel, deps, { ping: discord ? [discord] : [], anew: true });
    let own = false;
    if (!post && user && channels) {
      const mine = await channels.findChannel({ user_id: user }).catch(() => null);
      own = !!mine && (await postOwn(mine.webhook_url, { ...cardMessage(guild, members, r, [mine.discord_id], { buttons: false }) })) === "ok";
    }
    return { ping: post && !!discord, own, post, push: await push };
  }
  if (what === "yes") await pushAll(at, list, deps);
  // the rest only changes what the messages say
  const full = what === "bring" ? list.filter((r) => r.st === "ok" && isComplete(r)) : [];
  if (list.length > CARDS_MAX) return void (await showCards(at, list.filter((r) => r.m), channel, deps));
  for (const r of list) {
    if (full.includes(r) && r.au && r.au !== me.id) {
      const discord = channels ? (await channels.discordOf([r.au])).get(r.au) : null;
      await showCard(at, r, channel, deps, { ping: discord ? [discord] : [], anew: true });
      await pushTo([r.au], { title: `Everything for ${r.w}'s regear is there`, body: "Put it in the chest and say so.", url: link(r), tag: `regear-${r.id}` }, deps.regear);
    } else if (r.m) await showCard(at, r, channel, deps);
  }
  return {};
}

// ---- what somebody does

/** Reads a request into what the rule needs. */
async function read(what, body, member, guild, deps) {
  const now = deps.now().getTime();
  const id = Number.isInteger(body.id) ? body.id : undefined;
  if (what === "ask") {
    const more = { pl: typed(body.pl, 40), no: typed(body.no, 200), now };
    if (!body.event) return { ...more, p: (Array.isArray(body.items) ? body.items : []).filter((k) => typeof k === "string" && ITEM_KEY.test(k)).slice(0, 12).map(pieceOf) };
    const { e: event, other } = readKill(body.event, guild.region);
    need(event, 400, "This is not a link to a kill on Albion's killboard.");
    need(!other, 400, "This kill is on another server than your guild island.");
    need(more.pl, 400, "Say where it happened."); // before the killboard is asked
    const [death] = (await deathsOf(member, guild, deps, { event })).deaths;
    return { ...more, ...death };
  }
  if (what === "many") return { now, ids: (Array.isArray(body.ids) ? body.ids : []).filter(Number.isInteger), what: String(body.what ?? ""), why: typed(body.why, 200) };
  if (what === "fight") {
    const battle = Number.isSafeInteger(body.battle) && body.battle > 0 ? body.battle : 0;
    need(battle, 400, "Pick a fight first.");
    const wanted = new Set((Array.isArray(body.events) ? body.events : []).slice(0, MANY_MAX));
    const { enemy, deaths } = await fightOf(guild, battle, deps);
    const { members } = await deps.store.guildById(guild.id);
    return { now, pl: enemy ? `Fight against ${enemy}`.slice(0, 40) : "Guild fight", list: deaths.filter((x) => wanted.has(x.d.e)).map(({ d, p }) => ({ d, p, u: members.find((m) => m.name.toLowerCase() === d.n.toLowerCase())?.user_id })) };
  }
  if (what === "yes")
    return {
      id,
      now,
      off: Array.isArray(body.off) ? body.off : undefined,
      set: typed(body.set, 20) || undefined,
      qty: body.qty && typeof body.qty === "object" ? body.qty : undefined,
      add: (Array.isArray(body.add) ? body.add : []).filter((x) => typeof x?.k === "string" && ITEM_KEY.test(x.k)).slice(0, 12).map((x) => ({ ...pieceOf(x.k), n: x.n })),
      say: typed(body.say, 200),
      again: !!body.again
    };
  if (what === "no") return { id, now, why: typed(body.why, 200) };
  if (what === "ready") return { id, now, h: typeof body.h === "string" ? body.h : undefined, j: body.j };
  if (what === "take") return { id, now, on: !!body.on };
  if (what === "craft" || what === "bring" || what === "order" || what === "side") {
    need(typeof body.k === "string" && ITEM_KEY.test(body.k), 400, "Unknown item.");
    return { id, now, k: body.k, n: body.n, on: !!body.on, buy: !!body.buy, cu: typeof body.cu === "string" ? body.cu : "", ...(body.f === "bm" && { f: "bm" }), no: typed(body.no, 60), up: !!body.up, ...(typeof body.craft === "boolean" && { craft: body.craft }) };
  }
  return { id, now };
}
const LEAD = "Only leaders and officers can do this.";
/** A piece told by its name only: its slot says whether the guild replaces it, and how many of it. */
const pieceOf = (k) => {
  const s = slotOf(itemType(k));
  return { k, ...(s && { s }) };
};

/**
 * One action of a member about the guild's regears; answers what was reached, { id, ping?, own?, post?, push? }.
 * `ping` calls the player (without an id: everybody who has something waiting), `list` posts what is missing.
 */
export async function doRegear(what, body, { guild, member }, deps) {
  const me = { id: member.user_id, name: member.name, lead: isLead(member.role) };
  const { store } = deps;
  if (what === "ping" || what === "list") {
    need(me.lead, 403, LEAD);
    const at = await store.guildById(guild.id, { plan: true });
    at.guild.data = { ...freshDoc(), ...at.guild.data };
    return what === "ping" ? pingAll(at, body.id, me, deps) : postList(at, deps);
  }
  need(Object.hasOwn(REGEAR_ACTIONS, what), 400, "Unknown action.");
  need(what !== "fight" || me.lead, 403, LEAD);
  const data = await read(what, body, member, what === "fight" ? (await store.guildById(guild.id, { plan: true })).guild : guild, deps);
  const at = await changeGuild(store, guild.id, (doc) => [REGEAR_ACTIONS[what](doc, me, structuredClone(data))].flat());
  const list = at.result;
  if (what === "withdraw") {
    const channel = list[0].m && (await channelFor(deps.regear.channels, guild.id));
    if (channel) await deps.regear.messages.cut(channel.webhook_url, list[0].m);
    return { id: list[0].id };
  }
  // the change is made: whoever cannot be told does not undo it
  const reached = await (what === "many" ? tellMany(data.what, at, list, me, deps) : tell(what, at, list, me, deps)).catch((error) => (console.error("regear not told", error), {}));
  return { id: list[0]?.id, n: list.length, ...reached };
}

/**
 * An officer saved the whole plan (a chest log, a regear taken off the list): the messages of the regears it changed say so,
 * and who approved one hears when everything for it is there now. `before`: the plan it replaced.
 */
export async function tellSaved(at, before, userId, deps) {
  const old = new Map((before.rg ?? []).filter((r) => r.m).map((r) => [r.id, r]));
  if (!old.size) return;
  const { guild, members } = at;
  const card = (data, r) => JSON.stringify(cardMessage({ ...guild, data }, members, r));
  const now = guild.data.rg.filter((r) => old.has(r.id));
  const changed = now.filter((r) => card(before, old.get(r.id)) !== card(guild.data, r)).slice(0, CARDS_MAX);
  const isFull = (r) => r.st === "ok" && isComplete(r) && !isComplete(old.get(r.id));
  const me = { id: userId };
  const some = changed.filter(isFull);
  if (some.length) await tell("bring", at, some, me, deps);
  const rest = changed.filter((r) => !isFull(r));
  if (rest.length) await tell("save", at, rest, me, deps);
  const left = new Set(now.map((r) => r.id));
  const gone = [...old.values()].filter((r) => !left.has(r.id) && isLive(r)).slice(0, CARDS_MAX);
  const channel = gone.length ? await channelFor(deps.regear.channels, guild.id) : null;
  if (channel) for (const r of gone) await deps.regear.messages.cut(channel.webhook_url, r.m);
}

async function pingAll(at, id, me, deps) {
  const { rg } = at.guild.data;
  const list = rg.filter((r) => inChest(r) && (id == null || r.id === id));
  need(list.length, 404, id == null ? "No regear is waiting." : "This regear does not lie in a chest.");
  if (id != null) return { id, ...(await tell("ping", at, list, me, deps)) };
  const channel = await channelFor(deps.regear.channels, at.guild.id);
  need(channel, 404, "Your guild has no Discord channel. The leader can make one under Members.");
  const did = await postWaiting(at, list, channel, deps);
  need(did.post, 502, "Discord did not take the message. Try again in a minute.");
  return did;
}
/** One message for everybody whose regear is ready. */
async function postWaiting({ guild, members }, list, channel, { regear: { channels, messages } }) {
  const discord = await channels.discordOf(list.flatMap((r) => ownerOf(r, members) ?? []));
  const { status } = await messages.send(channel.webhook_url, waitingMessage(guild, list.map((r) => ({ r, discord: discord.get(ownerOf(r, members)) }))));
  return { post: status === "ok", ping: status === "ok" && discord.size > 0 };
}
async function postList({ guild }, deps) {
  const rows = needsOf(guild.data);
  need(rows.length, 404, "Nothing is missing.");
  const channel = await channelFor(deps.regear.channels, guild.id);
  need(channel, 404, "Your guild has no Discord channel. The leader can make one under Members.");
  const { status } = await deps.regear.messages.send(channel.webhook_url, listMessage(guild, rows));
  need(status === "ok", 502, "Discord did not take the message. Try again in a minute.");
  return { post: true };
}

/** Reminds, once, everybody whose regear lies in a chest for two days. For the cron job. */
export async function remindRegears(deps) {
  const { store } = deps;
  const now = deps.now().getTime();
  const late = (r) => r.st === "open" && !r.rm && now - (r.rt ?? r.at) > FORGOTTEN_MS && now - (r.rt ?? r.at) < 14 * DAY_MS;
  let sent = 0;
  for (const id of await store.guildsWaiting(FORGOTTEN_MAX)) {
    const found = await store.guildById(id, { plan: true });
    if (!found?.guild.data.rg.some(late)) continue;
    const at = await changeGuild(store, id, (doc) => doc.rg.filter(late).map((r) => ((r.rm = now), r)));
    for (const r of at.result) {
      await tell("ping", at, [r], { id: "" }, deps).catch((error) => console.error("regear reminder", error));
      sent++;
    }
  }
  return sent;
}
