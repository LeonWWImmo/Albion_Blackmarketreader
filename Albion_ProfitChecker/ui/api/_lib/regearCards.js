// What the guild's Discord channel says about its regears: one message per regear that changes with it, from
// the request to the pick-up. The buttons are answered in regearButtons.js.
import { button, row } from "./discordBits.js";
import { itemType } from "./itemNames.js";
import { QUALITY_NAMES, countOf, given, isCrafted, isComplete, isThere, keyName, killLink, missingOf, placeOf } from "./regears.js";

const SITE = "https://blackmarketreader.com";
const COLOR = { asked: 0xe5b84b, ok: 0x5b9cf0, open: 0x5cf0c8, wrong: 0xe06c5a, taken: 0x6b7280, no: 0x6b7280 };
const LINES_MAX = 25;

/** Text of players inside a message: no formatting, no pings, no links. */
// eslint-disable-next-line no-control-regex
export const plain = (value, max) => (typeof value === "string" ? value.replace(/[\u0000-\u001f\u007f\u200b-\u200f\u202a-\u202e*_`~|<>@#[\]\\]/g, "").trim().slice(0, max) : "");
/** The same without links turning blue: "a.b/c" stays text. */
const quiet = (value, max) => plain(value, max).replace(/https?:\/\//gi, "");
export const itemText = (key) => plain(keyName(key), 70);
export const silver = (n) => (n >= 1e9 ? `${(n / 1e9).toFixed(1)}b` : n >= 1e6 ? `${(n / 1e6).toFixed(1)}m` : n >= 1e3 ? `${Math.round(n / 1e3)}k` : String(Math.round(n))).replace(".0", "");
const when = (ms) => `<t:${Math.floor(ms / 1000)}:f>, <t:${Math.floor(ms / 1000)}:R>`;

export { button, row };
export const link = (label, url) => ({ type: 2, style: 5, label, url });
const siteLink = (label, region, r) => link(label, `${SITE}/islands?${r?.st === "open" ? `regear=${r.id}` : "guild=hall"}&server=${region}`);

const at = (doc, x) => {
  const place = placeOf(doc, x);
  return place && `${plain(place.house, 24)}, chest "${plain(place.chest, 24)}"`;
};
const count = (pieces) => {
  const n = new Map();
  for (const p of pieces) n.set(p.k, (n.get(p.k) ?? 0) + countOf(p));
  return [...n].map(([k, m]) => (m > 1 ? `${m}x ` : "") + itemText(k)).join(", ");
};

/** What was lost, better qualities by name. */
const lostGear = (r) => given(r).map((p) => `${countOf(p) > 1 ? `${countOf(p)}x ` : ""}${itemText(p.k)}${p.q > 1 ? ` (${QUALITY_NAMES[p.q]})` : ""}`).join(", ") || "nothing picked yet";
/** What is known about the death, as lines. */
function deathLines(region, r) {
  const { d } = r;
  const lines = [`**Where:** ${quiet(r.pl, 40) || "not said"}`];
  if (d) {
    lines.push(`**When:** ${when(d.t)}`);
    lines.push(`**Killed by:** ${plain(d.by, 24)}${d.bg ? ` (${plain(d.bg, 40)})` : ""}${d.c > 1 ? `, ${d.c} players` : ", alone"}`);
    lines.push(`**Item power:** ${d.ip}${d.kip ? ` against ${d.kip}` : ""}${d.kw ? `, killed with ${itemText(d.kw)}` : ""}`);
    if (d.v) lines.push(`**Lost:** ${silver(d.v)} silver`);
    if (d.n && d.n.toLowerCase() !== r.w.toLowerCase()) lines.push(`**Careful:** this is a death of ${plain(d.n, 24)}, not of ${plain(r.w, 24)}`);
  } else lines.push("**Told by hand,** there is no death from the killboard");
  if (r.no) lines.push(`**Note:** ${quiet(r.no, 200)}`);
  return lines;
}
/** Which piece lies where, and what is still to craft or buy. */
function pieceLines(doc, r) {
  const lines = [];
  const lies = new Map();
  for (const p of given(r)) if (isThere(p)) {
    const place = p.h ? at(doc, p) : `brought by ${plain(p.y, 24)}`;
    lies.set(place, [...(lies.get(place) ?? []), p]);
  }
  for (const [place, list] of lies) lines.push(`**${place}:** ${count(list)}`);
  const makers = new Map();
  for (const p of missingOf(r)) {
    const who = p.c ? `${plain(p.c, 24)} ${p.cb ? "buys" : "crafts"}` : isCrafted(doc, p.k) ? "To craft" : "To buy";
    makers.set(who, [...(makers.get(who) ?? []), p]);
  }
  for (const [who, list] of [...makers].sort((a, b) => !!a[1][0].c - !!b[1][0].c)) lines.push(`**${who}:** ${count(list)}`);
  return lines;
}

/** The message of one regear as it stands. `ping`: Discord accounts it calls. */
export function cardMessage(guild, members, r, ping = [], { buttons = true } = {}) {
  const { data: doc, region } = guild;
  const who = plain(r.w, 24);
  const by = plain(r.ab, 24);
  const calls = ping.slice(0, 20).map((id) => `<@${id}>`).join(" ");
  const pieces = count(given(r)) || "nothing picked yet";
  const set = r.gs ? [`**Set:** ${plain(r.r, 40)}, instead of what was lost`] : [];
  const said = r.say ? [`**${by || "An officer"} says:** ${quiet(r.say, 200)}`] : [];
  const [title, lines, actions] = {
    asked: () => [
      `${who} asks for a regear`,
      [...deathLines(region, r), `**Gear:** ${lostGear(r)}`],
      given(r).length ? [button(`regear:yes:${r.id}`, "Approve", 3), button(`regear:say:${r.id}`, "Approve with a comment", 2), button(`regear:no:${r.id}`, "Decline", 4)] : [siteLink("Pick the gear", region, r), button(`regear:no:${r.id}`, "Decline", 4)]
    ],
    ok: () => [
      isComplete(r) ? `Everything for ${who}'s regear is there` : `${who}'s regear is being put together`,
      [...set, ...pieceLines(doc, r), ...said, `-# Approved by ${by || "an officer"}`],
      [button(`regear:in:${r.id}`, "It is in the chest", isComplete(r) ? 3 : 1), ...(missingOf(r).some((p) => !p.c) ? [button(`regear:craft:${r.id}`, "I get something", 2)] : [])]
    ],
    open: () => [`${who}, your regear is ready`, [`**Where:** ${at(doc, r) ?? "ask an officer"}`, ...set, `**In it:** ${pieces}`, ...said], [button(`regear:got:${r.id}`, "I have it", 3)]],
    wrong: () => [`${who}'s regear was taken by ${plain(r.by, 24) || "somebody else"}`, [`**It was in:** ${at(doc, r) ?? "a chest that is gone"}`, `**In it:** ${pieces}`], [button(`regear:in:${r.id}`, "It is in the chest again", 1)]],
    taken: () => [`${who} has their regear`, [...set, `**In it:** ${pieces}`, ...(r.tb ? [`-# Marked by ${plain(r.tb, 24)}`] : [])], []],
    no: () => [`${who}'s regear was declined`, [...(r.why ? [`**Why:** ${quiet(r.why, 200)}`] : []), `-# Declined by ${by || "an officer"}`], []]
  }[r.st]();
  const over = r.st === "taken" || r.st === "no";
  const links = over || (r.st === "asked" && !given(r).length) ? [] : [siteLink(r.st === "open" ? "Show me the way" : "Open on the site", region, r)];
  if (r.d && !["open", "taken"].includes(r.st)) links.push(link("Killboard", killLink(region, r.d.e)));
  const all = buttons ? [...actions, ...links] : links;
  const weapon = given(r)[0] && itemType(given(r)[0].k);
  return {
    username: "Blackmarket Reader",
    avatar_url: `${SITE}/apple-touch-icon.png`,
    content: calls ? `${calls} **${title}**` : "",
    allowed_mentions: { parse: [], users: ping.slice(0, 20) },
    embeds: [
      {
        title,
        color: COLOR[r.st],
        description: lines.join("\n").slice(0, 4000),
        ...(weapon && !over && { thumbnail: { url: `https://render.albiononline.com/v1/item/${weapon}.png?size=160` } }),
        footer: { text: `${plain(guild.name, 32)} guild island` }
      }
    ],
    components: all.length ? [row(...all)] : []
  };
}

/** One message for everybody whose regear lies in a chest: [{ r, discord? }]. */
export function waitingMessage(guild, list) {
  const rest = list.length - LINES_MAX;
  const line = ({ r, discord }) => `- ${discord ? `<@${discord}>` : `**${plain(r.w, 24)}**`} (${plain(r.r, 40)}): ${at(guild.data, r) ?? "ask an officer"}`;
  const users = [...new Set(list.slice(0, LINES_MAX).flatMap((x) => x.discord ?? []))];
  return {
    username: "Blackmarket Reader",
    avatar_url: `${SITE}/apple-touch-icon.png`,
    // a ping only rings in the text, not inside the embed
    content: users.map((id) => `<@${id}>`).join(" "),
    allowed_mentions: { parse: [], users },
    embeds: [{ title: `${list.length} regears are ready`, color: COLOR.open, description: list.slice(0, LINES_MAX).map(line).join("\n") + (rest > 0 ? `\nAnd ${rest} more` : ""), footer: { text: `${plain(guild.name, 32)} guild island` } }],
    components: [row(link("Open the guild island", `${SITE}/islands?guild&server=${guild.region}`))]
  };
}

/** The deaths of a fight an officer approved together. */
export function fightMessage(guild, list) {
  const rest = list.length - LINES_MAX;
  const line = (r) => `- **${plain(r.w, 24)}**: ${itemText(given(r)[0].k)}${r.d?.ip ? `, item power ${r.d.ip}` : ""}`;
  return {
    username: "Blackmarket Reader",
    avatar_url: `${SITE}/apple-touch-icon.png`,
    allowed_mentions: { parse: [] },
    embeds: [{ title: `${list.length} regear${list.length === 1 ? "" : "s"} approved`, color: COLOR.ok, description: `${quiet(list[0].pl, 40)}\n${list.slice(0, LINES_MAX).map(line).join("\n")}${rest > 0 ? `\nAnd ${rest} more` : ""}`, footer: { text: `${plain(guild.name, 32)} guild island` } }],
    components: [row(link("Open the guild hall", `${SITE}/islands?guild=hall&server=${guild.region}`))]
  };
}

/** What has to be bought and crafted, for everybody in the channel. */
export function listMessage(guild, rows) {
  const names = (list) => `${list.slice(0, 4).map((w) => plain(w, 24)).join(", ")}${list.length > 4 ? ` and ${list.length - 4} more` : ""}`;
  const line = (x) => `- ${x.up ? "**Urgent** " : ""}${x.n}x **${itemText(x.k)}**${x.who.length ? ` for ${names(x.who)}` : ""}${x.no.length ? ` (${quiet(x.no[0], 60)})` : ""}${x.c ? `, ${plain(x.c, 24)} ${x.buy ? "buys" : "crafts"} it` : ""}`;
  const part = (name, list) => {
    const rest = list.length - LINES_MAX;
    return list.length ? [{ name, value: list.slice(0, LINES_MAX).map(line).join("\n") + (rest > 0 ? `\nAnd ${rest} more` : "") }] : [];
  };
  const parts = [...part("To buy", rows.filter((x) => x.buy)), ...part("To craft", rows.filter((x) => !x.buy && !x.f)), ...part("To craft for the Black Market", rows.filter((x) => !x.buy && x.f))];
  return {
    username: "Blackmarket Reader",
    avatar_url: `${SITE}/apple-touch-icon.png`,
    allowed_mentions: { parse: [] },
    embeds: [{ title: "The guild needs", color: COLOR.ok, description: parts.map((x) => `**${x.name}**\n${x.value}`).join("\n\n").slice(0, 4000), footer: { text: `${plain(guild.name, 32)} guild island` } }],
    components: [row(button("guild:needs", "I get something", 1), button("guild:mine", "I have something", 2), link("Open on the site", `${SITE}/islands?guild=needs&server=${guild.region}`))]
  };
}

/** The same news for a browser. */
export function playerMessage(guild, r) {
  if (r.st === "no") return { title: "Your regear was declined", body: r.why || `${guild.name} guild island` };
  if (r.st === "ok") return { title: "Your regear was approved", body: r.say || "You hear again when it lies in the chest." };
  return { title: "Your regear is ready", body: `${guild.name}: ${at(guild.data, r) ?? "ask an officer"}` };
}
