// The guild in its Discord channel besides the regears: /guild (how it stands), /needs (what to craft and buy, taking
// something, saying it is there) and /loot (one's part of the loot splits), with their buttons and lists. Who presses is
// known like in regearButtons.js; everything goes through regearDo.js and splitDo.js, the same way as on the site.
import { row } from "./discordBits.js";
import { myParts, overview } from "./guildCards.js";
import { owedTo } from "./lootSplits.js";
import { answers, cut, meet, wordsFor } from "./regearButtons.js";
import { itemText, link, plain } from "./regearCards.js";
import { doRegear, isLead } from "./regearDo.js";
import { needsOf } from "./regears.js";
import { doSplit } from "./splitDo.js";

const SITE = "https://blackmarketreader.com";
const OPTIONS_MAX = 25;
const COMMANDS = { guild: "overview", needs: "needs", loot: "part" };

export const isGuildInteraction = (data) => (data?.name && Object.hasOwn(COMMANDS, data.name)) || /^guild:/.test(data?.custom_id ?? "");

/** Everything of the guild one takes over or has: a list to pick from. The number says which line of needsOf() it is. */
const pickFrom = (custom_id, placeholder, rows, about) =>
  row({
    type: 3,
    custom_id,
    placeholder,
    min_values: 1,
    max_values: Math.min(OPTIONS_MAX, rows.length),
    options: rows.slice(0, OPTIONS_MAX).map((x) => ({ value: keyOf(x), label: cut(`${x.n}x ${itemText(x.k)}`), description: cut(about(x)) }))
  });
const keyOf = (x) => `${x.f || "-"}|${x.buy ? 1 : 0}|${x.k}`;
const lineOf = (value) => {
  const [f, buy, ...k] = String(value).split("|");
  return { k: k.join("|"), buy: buy === "1", ...(f === "bm" && { f }) };
};
const what = (x) => [x.up && "Urgent", x.buy ? "to buy" : x.f ? "to craft for the Black Market" : "to craft", x.who.length && `for ${x.who.length} regear${x.who.length > 1 ? "s" : ""}`, x.no[0]].filter(Boolean).join(", ");

/** The answer to a command, button or list about the guild; always sent already (null). deps: like regearButtons.js */
export async function handleGuildInteraction(interaction, deps) {
  const { discord } = deps;
  const { data } = interaction;
  const [, action, arg] = data.custom_id ? data.custom_id.split(":") : ["", COMMANDS[data.name]];
  const reply = answers(interaction);
  await reply.wait(discord, 5);
  const tell = (text, components) => reply.put(discord, text, components);
  try {
    const at = await meet(interaction, deps);
    if (at.sorry) {
      await tell(...at.sorry);
      return null;
    }
    const { guild, member, members } = at;
    const me = { id: member.user_id, name: member.name, lead: isLead(member.role) };
    const act = (run, name, body) => run(name, body, at, { ...deps, store: deps.islands });
    const open = (label) => [row(link(label, `${SITE}/islands?guild=${action === "part" ? "splits" : "needs"}&server=${guild.region}`))];
    const rows = needsOf(guild.data);
    if (action === "overview") {
      const known = await deps.store.discordOf(members.map((m) => m.user_id)).then((x) => x.size, () => null);
      await tell(...overview({ guild, members }, me, known));
    } else if (action === "needs") {
      const free = rows.filter((x) => !x.c);
      if (!free.length) await tell(rows.length ? "Everything that is missing is taken already." : "Nothing is missing right now.", open("Craft and buy on the site"));
      else await tell(`**What do you take care of?** The others see that it is yours.${free.length > OPTIONS_MAX ? `\n-# The first ${OPTIONS_MAX} of ${free.length}, all of them are on the site` : ""}`, [pickFrom("guild:take", "Pick one or more", free, what), ...open("Craft and buy on the site")]);
    } else if (action === "take") {
      const taken = [];
      let no = "";
      for (const value of data.values ?? []) {
        const x = lineOf(value);
        await act(doRegear, "craft", { ...x, on: true }).then(() => taken.push(itemText(x.k)), (error) => (no = wordsFor(error)));
      }
      await tell(taken.length ? `**You take care of:** ${taken.join(", ")}.\nWhen it lies in a chest of the guild island, use **/guild** and **I have something**.` : no, open("Materials and more"));
    } else if (action === "mine") {
      const mine = rows.filter((x) => x.c && x.cu === me.id);
      if (!mine.length) await tell("You do not take care of anything right now. **/needs** shows what is missing.");
      else await tell("**What lies in a chest of the guild island now?**", [pickFrom("guild:bring", "Pick one or more", mine, what)]);
    } else if (action === "bring") {
      const there = [];
      let no = "";
      for (const value of data.values ?? []) {
        const x = lineOf(value);
        await act(doRegear, "bring", { ...x, cu: me.id }).then(() => there.push(itemText(x.k)), (error) => (no = wordsFor(error)));
      }
      await tell(there.length ? `**Thank you!** It is off the list: ${there.join(", ")}.` : no);
    } else if (action === "part") {
      const owed = owedTo(guild.data, me).filter(({ s }) => !arg || s.id === Number(arg));
      await tell(...(arg && !owed.length ? [partOfText(guild, me, Number(arg)), []] : myParts(owed)));
    } else if (action === "paid") {
      await act(doSplit, "pay", { id: Number(arg), own: true, on: true });
      await tell("**Noted.** You got your part of this one.");
    } else await tell("This button does nothing any more.");
  } catch (error) {
    await tell(wordsFor(error));
  }
  return null;
}
/** Why there is nothing for them in one split. */
function partOfText(guild, me, id) {
  const s = (guild.data.ls ?? []).find((x) => x.id === id);
  if (!s) return "This loot split is not on the list any more.";
  const inIt = s.p.some((x) => (x.u ? x.u === me.id : x.w.toLowerCase() === me.name.toLowerCase()));
  return inIt ? `You were paid from **${plain(s.n, 40)}** already.` : "You are not in this loot split. Ask your officers if you were there.";
}
