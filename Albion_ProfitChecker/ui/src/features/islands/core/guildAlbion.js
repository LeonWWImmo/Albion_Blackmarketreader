// The guild behind a guild island as Albion's killboard and the guild pages know it (/api/guild): who is in it, who
// was here lately, their fame and their fights. An officer connects it once (doc.g); the island's own members are
// matched by name. All of it is public game data; nothing about the island is sent there.
import { KEEP_MS, gotLately } from "../../../../api/_lib/regears.js";
import { api } from "./api.js";
import { guild } from "./guild.js";
import { EXAMPLE_FIGHTS, exampleRoster } from "./guildExample.js";
import { ui } from "./state.js";

/** state: "" nothing asked yet, "load", "ok", "error". fights is null while (or when) only they are missing. */
export const albion = { key: "", state: "", error: "", page: null, fights: null, at: 0 };
const FRESH_MS = 5 * 60_000;
/** A fight counts for who came when so many of the guild were in it; smaller ones only when there are no such. */
const GUILD_FIGHT = 5;

export const connected = () => guild.doc?.g ?? null;
const keyOf = () => (guild.info?.example ? "example" : connected() ? `${ui.region}:${connected().id}` : "");

/** Loads the guild's page and its fights; `draw` is called when something came in. */
export async function loadAlbion(draw, fresh = false) {
  const key = keyOf();
  if (key !== albion.key) Object.assign(albion, { key, state: "", error: "", page: null, fights: null, at: 0 });
  if (!key || albion.state === "load" || (!fresh && albion.state === "ok" && Date.now() - albion.at < FRESH_MS)) return;
  if (key === "example") {
    Object.assign(albion, { state: "ok", page: exampleRoster(), fights: EXAMPLE_FIGHTS, at: Date.now() });
    return draw();
  }
  albion.state = "load";
  const { region } = ui;
  const { id, s } = connected();
  const still = () => albion.key === key;
  const fights = api.albion("fights", { region, id }).then(
    ({ fights: list }) => still() && ((albion.fights = list), draw()),
    () => {} // the members show without them
  );
  try {
    const page = await api.albion("guild", { region, slug: s, id });
    if (still()) Object.assign(albion, { state: "ok", error: "", page, at: Date.now() });
  } catch (error) {
    if (still()) Object.assign(albion, { state: "error", error: error.message });
  }
  if (still()) draw();
  await fights;
}

/** The fights that count for attendance. */
export function guildFights() {
  const all = albion.fights ?? [];
  const big = all.filter((f) => f.ours.length >= GUILD_FIGHT);
  return big.length ? big : all;
}
/**
 * Everybody of the guild and of the island as one list: { name, here: their account on the island | null, of: them on the guild
 * page | null, fights: [there, all] | null, got: { n, v } approved in 30 days }.
 */
export function roster(now = Date.now()) {
  const list = new Map();
  const row = (name) => {
    const id = name.toLowerCase();
    if (!list.has(id)) list.set(id, { name, here: null, of: null, fights: null, got: { n: 0, v: 0 } });
    return list.get(id);
  };
  for (const m of guild.info.members) row(m.name).here = m;
  for (const m of albion.page?.activity.members ?? []) row(m.name).of = m;
  if (albion.fights) {
    const fights = guildFights();
    const came = new Map();
    for (const f of fights) for (const p of f.ours) came.set(p.name.toLowerCase(), (came.get(p.name.toLowerCase()) ?? 0) + 1);
    for (const [id, x] of list) if (x.of) x.fights = [came.get(id) ?? 0, fights.length];
  }
  for (const r of guild.doc.rg) {
    if (r.st === "asked" || r.st === "no" || now - (r.ot ?? r.at) >= KEEP_MS) continue;
    const { got } = list.get(r.w.toLowerCase()) ?? {};
    if (!got) continue;
    got.n++;
    got.v += r.p.reduce((sum, p) => sum + (p.x ? 0 : p.v ?? 0), 0) || (r.d?.v ?? 0);
  }
  return [...list.values()];
}
/** What the guild knows of the player of one regear. */
export function playerOf(r, now = Date.now()) {
  const id = r.w.toLowerCase();
  const fights = albion.fights && guildFights();
  return {
    of: albion.page?.activity.members.find((m) => m.name.toLowerCase() === id) ?? null,
    fights: fights?.length ? [fights.filter((f) => f.ours.some((p) => p.name.toLowerCase() === id)).length, fights.length] : null,
    got: gotLately(guild.doc, r, now)
  };
}
/** The guild fight a death belongs to, when the killboard lists it. */
export const fightOfDeath = (d) => (d?.b && albion.fights?.find((f) => f.id === d.b)) || null;

/** Guilds that are likely this one: the ones the officer marked on the guild page, then those with a name like the island's. */
export async function suggestGuilds() {
  const { region } = ui;
  const [mine, named] = await Promise.all([
    api.albion("mine", {}, true).then((x) => x.guilds.filter((g) => g.region === region), () => []),
    searchGuilds(guild.info.name).catch(() => [])
  ]);
  const same = named.filter((g) => g.name.toLowerCase() === guild.info.name.toLowerCase());
  const seen = new Set();
  return [...mine, ...same].filter((g) => !seen.has(g.id) && seen.add(g.id)).map(({ id, name, slug }) => ({ id, name, slug })).slice(0, 5);
}
export const searchGuilds = (q) => (q.trim().length < 2 ? Promise.resolve([]) : api.albion("search", { region: ui.region, q: q.trim().replace(/\s+/g, " ").toLowerCase() }).then((x) => x.guilds));
