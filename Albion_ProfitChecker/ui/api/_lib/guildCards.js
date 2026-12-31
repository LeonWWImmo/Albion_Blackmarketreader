// What the bot says in a guild's Discord channel besides the regears (regearCards.js): how the guild stands, its loot
// splits, what one can take over. The buttons are answered in guildButtons.js.
import { button, row } from "./discordBits.js";
import { isPaid, openSplits, owedTo, unpaidOf } from "./lootSplits.js";
import { itemText, link, plain, silver } from "./regearCards.js";
import { inChest, isMine, needsOf, placeOf } from "./regears.js";

const SITE = "https://blackmarketreader.com";
const COLOR = { open: 0xe5b84b, done: 0x6b7280, plain: 0x5b9cf0 };
export const NAMES_MAX = 8;

/** To the last silver: this is what one is handed. */
const exact = (n) => n.toLocaleString("en-US");
const quiet = (value, max) => plain(value, max).replace(/https?:\/\//gi, "");
const hall = (region, tab = "hall") => `${SITE}/islands?guild=${tab}&server=${region}`;
const some = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
/** "Mira, Osric and 3 more" */
export const names = (list, max = NAMES_MAX) => {
  const all = [...new Set(list)];
  return all.slice(0, max).map((w) => plain(w, 24)).join(", ") + (all.length > max ? ` and ${all.length - max} more` : "");
};

/** The message of one loot split: the sum and who still waits. Never what is still to be paid: from one payment to the next that tells what one player gets. */
export function splitMessage(guild, s, ping = []) {
  const { n } = unpaidOf([s]);
  const done = isPaid(s);
  const calls = ping.map((id) => `<@${id}>`).join(" ");
  const lines = [
    `**Loot:** ${silver(s.t)} silver`,
    ...(s.gv && s.g ? [`**For the guild:** ${silver(s.gv)} (${s.g}%)`] : []),
    `**Split between:** ${some(s.p.length, "player")}`,
    ...(s.no ? [`**Note:** ${quiet(s.no, 200)}`] : []),
    done ? "Everybody was paid." : `**Not paid yet:** ${names(s.p.filter((x) => !x.pd).map((x) => x.w), 30)}`,
    `-# Made by ${plain(s.by, 24)}`
  ];
  return {
    username: "Blackmarket Reader",
    avatar_url: `${SITE}/apple-touch-icon.png`,
    // a ping only rings in the text, not inside the embed
    content: calls ? `${calls} **You get a part of the loot**` : "",
    allowed_mentions: { parse: [], users: ping },
    embeds: [{ title: `Loot split: ${quiet(s.n, 40)}`, color: done ? COLOR.done : COLOR.open, description: lines.join("\n").slice(0, 4000), footer: { text: `${plain(guild.name, 32)} guild island${done ? "" : `, ${n} of ${s.p.length} open`}` } }],
    components: done ? [] : [row(button(`guild:part:${s.id}`, "My part", 1), button(`guild:paid:${s.id}`, "I got it", 3), link("Open on the site", hall(guild.region, "splits")))]
  };
}

/** How the guild stands, for who asks with /guild: [text, buttons]. `connected`: how many members the bot knows. */
export function overview({ guild, members }, me, connected) {
  const { data: doc, region } = guild;
  const count = (st) => doc.rg.filter((r) => r.st === st).length;
  const rows = needsOf(doc);
  const pieces = (list) => list.reduce((n, x) => n + x.n, 0);
  const own = rows.filter((x) => x.c && x.cu === me.id);
  const lines = [`## ${quiet(guild.name, 32)}`];
  const mine = doc.rg.filter((r) => isMine(r, me));
  const ready = mine.filter(inChest);
  for (const r of ready.slice(0, 5)) {
    const at = placeOf(doc, r);
    lines.push(`🎁  **Your regear is ready**${at ? `: ${plain(at.house, 24)}, chest "${plain(at.chest, 24)}"` : ""}`);
  }
  const owed = owedTo(doc, me);
  if (owed.length) lines.push(`💰  **You get ${silver(owed.reduce((n, x) => n + x.part.v, 0))} silver** from ${some(owed.length, "loot split")}`);
  if (own.length) lines.push(`🔨  **You take care of:** ${own.slice(0, 5).map((x) => `${x.n}x ${itemText(x.k)}`).join(", ")}${own.length > 5 ? ` and ${own.length - 5} more` : ""}`);
  if (lines.length > 1) lines.push("");
  if (me.lead) {
    const asked = doc.rg.filter((r) => r.st === "asked");
    lines.push(`🛡️  **Regears:** ${asked.length} to decide, ${count("ok")} being put together, ${doc.rg.filter(inChest).length} ready${asked.length ? `\n-# Waiting for you: ${names(asked.map((r) => r.w))}` : ""}`);
    const open = openSplits(doc);
    const due = unpaidOf(open);
    lines.push(`💰  **Loot splits:** ${open.length ? `${open.length} open, ${silver(due.v)} for ${some(due.n, "player")} not paid yet` : doc.ls?.length ? "everybody was paid" : "nothing open"}`);
  } else {
    const going = mine.filter((r) => r.st === "asked" || r.st === "ok").length;
    lines.push(`🛡️  **Your regears:** ${going ? `${going} on the way` : "nothing open"}`);
  }
  const free = rows.filter((x) => !x.c);
  lines.push(`🔨  **Craft and buy:** ${free.length ? `${pieces(free)} still to get, ${pieces(rows) - pieces(free)} taken` : rows.length ? "everything is taken" : "nothing is missing"}`);
  lines.push(`👥  **Members:** ${members.length}${connected === null ? "" : `, ${connected} connected with Discord`}`);
  const buttons = [button("regear:ask", "Ask for a regear", 1), ...(free.length ? [button("guild:needs", "What is missing", 2)] : []), ...(own.length ? [button("guild:mine", "I have something", 2)] : []), ...(owed.length ? [button("guild:part", "My loot", 2)] : []), link("Open the guild hall", hall(region))];
  return [lines.join("\n").slice(0, 1900), [row(...buttons)]];
}

/** What a player gets from the open splits, one line each, with a button where there is one only. */
export function myParts(owed) {
  if (!owed.length) return ["Nothing is open for you right now. When your officers split the loot of a fight you were in, your part shows up here.", []];
  const lines = owed.slice(0, 15).map(({ s, part }) => `- **${exact(part.v)} silver** from ${quiet(s.n, 40)}, <t:${Math.floor(s.at / 1000)}:d>${part.r ? ` (${silver(part.r)} of it for repairs)` : ""}`);
  const all = owed.reduce((n, x) => n + x.part.v, 0);
  return [`${owed.length > 1 ? `**${exact(all)} silver** in all:\n` : ""}${lines.join("\n")}${owed.length > 15 ? `\nAnd ${owed.length - 15} more` : ""}`, [row(...owed.slice(0, 4).map(({ s }) => button(`guild:paid:${s.id}`, owed.length > 1 ? `I got: ${quiet(s.n, 40)}`.slice(0, 80) : "I got it", 3)))]];
}
