// The server's side of loot splits (the rules are in lootSplits.js): makes a change in the guild's plan, keeps the split's
// message in the guild's Discord channel up to date and calls who gets something. The site and the buttons on Discord
// (guildButtons.js) both come through here. deps: like regearDo.js.
import { splitMessage } from "./guildCards.js";
import { PARTS_MAX, SPLITS_MAX, SPLIT_ACTIONS, SPLIT_NAME_MAX, isPaid, unpaidOf } from "./lootSplits.js";
import { changeGuild, channelFor, isLead, pushTo, typed } from "./regearDo.js";
import { freshDoc, need } from "./regears.js";

/** More names do not fit into one message. */
const PINGS_MAX = 80;
/** Messages changed after one click; more at once would only run into Discord's limits. */
const CARDS_MAX = 10;
const NO_CHANNEL = "Your guild has no Discord channel. The leader can make one under Members.";

/** Puts the message of a split in the guild's channel, or changes the one there. `anew`: a new one that calls everybody who still gets something. */
async function showSplit({ guild }, s, { store, regear: { messages, channels } }, anew = false) {
  const channel = await channelFor(channels, guild.id);
  if (!channel) return { post: false, no: true };
  if (s.m && !anew) return { post: (await messages.edit(channel.webhook_url, s.m, splitMessage(guild, s))).status === "ok" };
  if (!anew) return { post: false };
  const users = s.p.flatMap((x) => (x.pd || !x.u ? [] : [x.u]));
  const calls = users.length ? [...(await channels.discordOf(users)).values()].slice(0, PINGS_MAX) : [];
  const { status, id } = await messages.send(channel.webhook_url, splitMessage(guild, s, calls));
  if (status === "gone") await channels.removeGuildChannel(channel.channel_id).catch(() => {});
  if (status !== "ok") return { post: false };
  if (s.m) await messages.cut(channel.webhook_url, s.m);
  if (id)
    await changeGuild(store, guild.id, (doc) => {
      const now = (doc.ls ?? []).find((x) => x.id === s.id);
      if (now) now.m = id;
    }).catch(() => {});
  return { post: true, ping: calls.length, left: s.p.filter((x) => !x.pd).length - calls.length };
}

const read = (body, members, now) => ({
  now,
  members: members.map((m) => ({ id: m.user_id, name: m.name })),
  ...(Number.isInteger(body.id) && { id: body.id }),
  n: typed(body.n, SPLIT_NAME_MAX),
  no: typed(body.no, 200),
  w: typed(body.w, 24),
  own: !!body.own,
  on: !!body.on,
  ids: (Array.isArray(body.ids) ? body.ids : []).slice(0, SPLITS_MAX),
  v: body.v,
  t: body.t,
  g: body.g,
  p: (Array.isArray(body.p) ? body.p : []).slice(0, PARTS_MAX + 1).map((x) => ({ w: typed(x?.w, 24), s: x?.s, r: x?.r }))
});

/** One action about loot splits; answers { id, post?, ping? }. `post` puts the message in the channel again and calls who was not paid yet. */
export async function doSplit(what, body, { guild, member }, deps) {
  const me = { id: member.user_id, name: member.name, lead: isLead(member.role) };
  const { store } = deps;
  if (what === "post") {
    need(me.lead, 403, "Only leaders and officers can do this.");
    const at = await store.guildById(guild.id, { plan: true });
    at.guild.data = { ...freshDoc(), ...at.guild.data };
    const s = (at.guild.data.ls ?? []).find((x) => x.id === body.id);
    need(s, 404, "This loot split is not on the list any more.");
    const did = await showSplit(at, s, deps, true);
    need(!did.no, 404, NO_CHANNEL);
    need(did.post, 502, "Discord did not take the message. Try again in a minute.");
    return { id: s.id, ...did };
  }
  need(Object.hasOwn(SPLIT_ACTIONS, what), 400, "Unknown action.");
  const at = await changeGuild(store, guild.id, (doc, members) => SPLIT_ACTIONS[what](doc, me, read(body, members, deps.now().getTime())));
  // paid over several splits at once: each has a message of its own
  if (Array.isArray(at.result)) {
    for (const s of at.result.slice(0, CARDS_MAX)) await showSplit(at, s, deps).catch((error) => console.error("loot split not told", error));
    return { n: at.result.length };
  }
  const s = at.result;
  if (what === "drop") {
    const channel = s.m && (await channelFor(deps.regear.channels, guild.id));
    if (channel) await deps.regear.messages.cut(channel.webhook_url, s.m);
    return { id: s.id };
  }
  // the change is made: whoever cannot be told does not undo it
  const did = await showSplit(at, s, deps, what === "save" && !body.id && !isPaid(s)).catch((error) => (console.error("loot split not told", error), {}));
  if (what === "save" && !body.id && unpaidOf([s]).n) await pushTo(s.p.flatMap((x) => (x.u && !x.pd && x.u !== me.id ? [x.u] : [])), { title: `Loot split: ${s.n}`, body: "You get a part of it.", url: `/islands?guild=splits&server=${guild.region}`, tag: `split-${s.id}` }, deps.regear);
  return { id: s.id, post: did.post, ping: did.ping ?? 0, left: did.left ?? 0 };
}
