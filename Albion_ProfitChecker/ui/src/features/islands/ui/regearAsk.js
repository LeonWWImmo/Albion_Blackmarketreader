// "Ask for a regear": the player's last deaths come from Albion's killboard by themselves, they pick one and say where it
// was. Without the killboard (slow, or a character it does not know) it is told by hand.
import { api, signedIn } from "../core/api.js";
import { ago, esc, fmt, fmtInt, icon } from "../core/format.js";
import { doRegear, guild } from "../core/guild.js";
import { EXAMPLE_DEATHS } from "../core/guildExample.js";
import { loadNames } from "../core/items.js";
import { itemOf, matchNames } from "../core/market.js";
import { pic as itemPic, nameOf, qualityOf, slotName } from "./hallKit.js";
import { ui } from "../core/state.js";
import { SLOTS_FIRST, isLive, keyName } from "../../../../api/_lib/regears.js";
import { q, register } from "./actions.js";
import { renderIns } from "./app.js";
import { $, toast } from "./kit.js";
import { closeStage, openStage } from "./stage.js";

const ITEMS_MAX = 12;
/** deaths: null while they load; pick: the one chosen (its number, "hand" for told by hand); items: what was lost, by hand. */
const FRESH = { deaths: null, name: "", error: "", pick: null, pl: "", no: "", link: "", items: [], busy: false, msg: "", linked: null };
const form = structuredClone(FRESH);
let turn = 0;

const pic = (key) => `<img src="${icon(esc(itemOf(key).img), 96)}" alt="${esc(keyName(key))}" title="${esc(keyName(key))}">`;
const slots = () => guild.doc.sl ?? SLOTS_FIRST;
export const asksRegear = () => !!$("#ask9");
export const closeAskRegear = () => closeStage("ask9");

const STATE = { asked: "Asked for", ok: "Approved", no: "Declined", open: "Ready", wrong: "Ready", taken: "Done" };
function deathHTML({ d, p, st }) {
  const lost = p.filter((x) => slots().includes(x.s));
  const kept = p.length - lost.length;
  return `<button class="dt9 ${form.pick === d.e ? "on" : ""}" ${st ? "disabled" : ""} data-click="askPick(${+d.e})" aria-pressed="${form.pick === d.e}">
    <span class="wn"><b>${ago(d.t)}</b><small>killed by ${esc(d.by)}${d.c > 1 ? ` and ${fmtInt(d.c - 1)} more` : ""}</small></span>
    <span class="ip11"><b class="num">${fmtInt(d.ip)}</b><small>${d.kip ? `vs ${fmtInt(d.kip)}` : "IP"}</small></span>
    <span class="pc">${lost.map((x) => `<span title="${esc(`${nameOf(x.k)}${x.q > 1 ? `, ${qualityOf(x.q)}` : ""}`)}">${itemPic(x.k, x.q)}</span>`).join("")}${kept ? `<em title="Not replaced by your guild">+${kept}</em>` : ""}</span>
    <span class="wr">${st ? `<b class="dim">${STATE[st]}</b>` : `<b class="num">${d.v ? fmt(d.v) : "–"}</b><small>lost</small>`}</span></button>`;
}
function listHTML() {
  if (form.error) return `<div class="em9 wrn" role="status">${esc(form.error)}<button class="btn" data-click="askLook(true)">Try again</button></div>`;
  if (!form.deaths) return '<div class="em9" role="status">Getting your last deaths from Albion\'s killboard</div>';
  const list = [...(form.linked ? [form.linked] : []), ...form.deaths.filter((x) => x.d.e !== form.linked?.d.e)];
  if (!list.length) return `<div class="em9">${form.name ? `The killboard shows no deaths of <b>${esc(form.name)}</b>.` : `The killboard does not know <b>${esc(myName())}</b>. Is your name in the guild the one of your character?`}</div>`;
  return `<div class="dts9">${list.map(deathHTML).join("")}</div>`;
}
const myName = () => guild.info.members.find((m) => m.id === guild.info.me)?.name ?? "";

function handHTML() {
  const items = form.items.map((k, i) => `<button class="it9" data-click="askCut(${i})" title="Take ${esc(keyName(k))} off the list">${pic(k)}<span class="ms">close</span></button>`).join("");
  return `<div class="hn9"><label>What did you lose?</label><div class="its9">${items}${form.items.length < ITEMS_MAX ? `<input class="inp" id="askQ" type="search" autocomplete="off" placeholder="Add an item, like Elder's Mace .1" data-input="askFind(this.value)">` : ""}</div><div class="lst" id="askHits"></div></div>`;
}
function moreHTML() {
  if (!form.pick) return "";
  const hand = form.pick === "hand";
  const ready = form.pl.trim() && (!hand || form.items.length || form.no.trim());
  return `<div class="aqf9">${hand ? handHTML() : ""}
    <label for="askPl">Where did it happen?</label><input class="inp" id="askPl" maxlength="40" autocomplete="off" placeholder="Zone, portal or dungeon" value="${esc(form.pl)}" data-input="askField('pl',this.value)" data-enter="askSend()">
    <label for="askNo">${hand ? "When was it, and what happened?" : "Anything the officers should know?"}</label><input class="inp" id="askNo" maxlength="200" autocomplete="off" placeholder="${hand ? "Today 19:30, guild fight" : "Optional"}" value="${esc(form.no)}" data-input="askField('no',this.value)" data-enter="askSend()">
    <button class="btn primary wide" id="askGo" data-click="askSend()" ${ready && !form.busy ? "" : "disabled"}>${form.busy ? "Sending" : "Send the request"}</button></div>`;
}
function draw() {
  const el = $("#ask9");
  if (!el || !guild.info) return;
  const { scrollTop } = el;
  el.innerHTML = `<div class="aq9"><button class="cl9" data-click="closeAskRegear()" aria-label="Close"><span class="ms">close</span></button>
    <h2>${form.pick === "hand" ? "What happened?" : "Which death was it?"}</h2><p>${form.pick === "hand" ? "Say it in your own words." : "Pick it and say where it was."} Your officers decide, and you are told when the gear lies in the chest.</p>
    ${form.pick === "hand" ? "" : listHTML()}
    <div class="ot9">${form.pick === "hand" ? '<button class="tl8" data-click="askPick(null)">Back to my deaths</button>' : `<button class="tl8" data-click="askLook(true)">Look again</button><button class="tl8" data-click="askPick('hand')">Tell it by hand</button>`}</div>
    ${form.pick === "hand" ? "" : `<div class="lnk9"><input class="inp" id="askLn" maxlength="200" autocomplete="off" aria-label="Link to a kill" placeholder="Or paste a killboard link of an older one" value="${esc(form.link)}" data-input="askField('link',this.value)" data-enter="askLink()"><button class="btn" data-click="askLink()">Get it</button></div>`}
    <div class="wrn" id="askMsg" role="status">${esc(form.msg)}</div>${moreHTML()}
    ${form.pick === "hand" ? "" : "<small>A death shows up on the killboard a few minutes after the fight.</small>"}</div>`;
  el.scrollTop = scrollTop;
}

async function look(fresh = false) {
  const mine = ++turn;
  const still = () => mine === turn && asksRegear();
  Object.assign(form, { deaths: null, error: "", msg: "" });
  draw();
  try {
    const [answer] = await Promise.all([guild.info.example ? exampleDeaths() : api.deaths(ui.region, fresh ? { fresh: 1 } : {}), loadNames().catch(() => {})]);
    if (!still()) return;
    Object.assign(form, answer);
  } catch (error) {
    if (!still()) return;
    form.error = error.message;
  }
  draw();
}
const exampleDeaths = () => {
  const asked = new Map(guild.doc.rg.filter((r) => r.d).map((r) => [r.d.e, r.st]));
  return { name: "You", deaths: EXAMPLE_DEATHS.map((x) => ({ ...x, ...(asked.has(x.d.e) && { st: asked.get(x.d.e) }) })) };
};
/** The death behind a pasted link goes to the top and is picked. */
async function fromLink() {
  const kill = form.link.trim();
  if (!kill || form.busy) return;
  if (guild.info.example) return say("On the example island the deaths above are made up. Links work in your own guild.");
  form.busy = true;
  say("Getting it from the killboard");
  try {
    const { deaths } = await api.deaths(ui.region, { kill });
    const [found] = deaths;
    Object.assign(form, { linked: found, pick: found.st ? null : found.d.e, link: "", msg: found.st ? "This one was asked for already." : "", ...(form.error && { error: "", deaths: [] }) });
  } catch (error) {
    form.msg = error.message;
  }
  form.busy = false;
  draw();
}
function say(text) {
  form.msg = text;
  const el = $("#askMsg");
  if (el) el.textContent = text;
}

async function send() {
  if (form.busy || !form.pick) return;
  const { pick, items } = form;
  const pl = form.pl.trim();
  const no = form.no.trim();
  if (!pl) return say("Say where it happened.");
  const death = pick !== "hand" && [form.linked, ...(form.deaths ?? [])].find((x) => x?.d.e === pick);
  form.busy = true;
  draw();
  try {
    if (guild.info.example) await doRegear("ask", { pl, no, ...(death ? { d: death.d, p: death.p } : { p: items.map((k) => ({ k, ...(slotName(k) && { s: slotName(k) }) })) }) });
    else await doRegear("ask", { pl, no, ...(death ? { event: pick } : { items }) });
  } catch (error) {
    Object.assign(form, { busy: false, msg: error.message });
    return draw();
  }
  if (!ui.root) return;
  form.busy = false;
  closeAskRegear();
  renderIns();
  toast("<b>Your officers have it.</b> You see in the guild hall how far it is.", 7000);
}

export function openAskRegear() {
  if (!guild.info) return;
  if (!guild.info.example && !signedIn()) return;
  Object.assign(form, structuredClone(FRESH));
  openStage("ask9", "Ask for a regear");
  void look();
}
/** The player's requests that are not over yet. */
export const myRegears = () => (guild.info && guild.doc ? guild.doc.rg.filter((r) => isLive(r) && (r.u ? r.u === guild.info.me : r.w.toLowerCase() === myName().toLowerCase())) : []);

register({
  askRegear: openAskRegear,
  closeAskRegear,
  askLook: (fresh) => void look(fresh),
  askPick(pick) {
    Object.assign(form, { pick, msg: "" });
    if (pick === "hand") void loadNames().catch(() => say("The item list did not load. Write what you lost below."));
    draw();
    if (pick && innerWidth > 700) $(pick === "hand" ? "#askQ" : "#askPl")?.focus();
    if (pick) $("#askGo")?.scrollIntoView({ block: "nearest" });
  },
  askField(name, value) {
    form[name] = value;
    const go = $("#askGo");
    if (go) go.disabled = !(form.pl.trim() && (form.pick !== "hand" || form.items.length || form.no.trim())) || form.busy;
  },
  askLink: () => void fromLink(),
  askSend: () => void send(),
  askFind(text) {
    const e = /\s?[.@]([1-4])\s*$/.exec(text);
    const hits = matchNames(e ? text.slice(0, e.index) : text, 5).map((n) => `${n}|${e ? e[1] : 0}`);
    $("#askHits").innerHTML = hits.map((k) => `<button class="ln" data-click="askAdd(${q(k)})"><img src="${icon(itemOf(k).img, 64)}" alt=""><span class="tx"><b>${esc(keyName(k))}</b></span><span class="ms">add</span></button>`).join("");
  },
  askAdd(k) {
    if (form.items.length < ITEMS_MAX) form.items.push(k);
    draw();
    $("#askQ")?.focus();
  },
  askCut(i) {
    form.items.splice(i, 1);
    draw();
  }
});
