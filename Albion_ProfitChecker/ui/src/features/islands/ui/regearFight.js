// "Whole fight": an officer picks a fight of the guild, sees everybody who died in it with their gear and item power, and
// gives all of them a regear at once. The fights come from the guild page, the deaths from the killboard.
import { doubtsOf, given, SLOTS_FIRST } from "../../../../api/_lib/regears.js";
import { api } from "../core/api.js";
import { esc, fmt, fmtInt } from "../core/format.js";
import { canEdit, guild } from "../core/guild.js";
import { albion, connected } from "../core/guildAlbion.js";
import { exampleFight } from "../core/guildExample.js";
import { ui } from "../core/state.js";
import { register } from "./actions.js";
import { act, hall, nameOf, pic, plural, qualityOf, since } from "./hallKit.js";
import { $ } from "./kit.js";
import { showApproved } from "./regearBoard.js";
import { closeStage, openStage } from "./stage.js";

const FIGHTS = 12;
/** fight: the one picked; deaths: null while they load; sel: the numbers of the chosen ones; more: older fights are shown. */
const FRESH = { fight: null, deaths: null, enemy: "", complete: true, error: "", more: false, busy: false };
const view = { ...FRESH, sel: new Set() };
let turn = 0;

export const picksFight = () => !!$("#fight9");
/** One step back: from the deaths to the fights, then out. */
export function backFight() {
  if (!view.fight) return closeStage("fight9");
  turn++;
  Object.assign(view, FRESH);
  draw();
}

/** A death as the regear it would become. */
const asRegear = ({ d, p }) => ({ id: 0, w: d.n, d, st: "asked", p: p.map((x) => ({ ...x, ...(x.s && !(guild.doc.sl ?? SLOTS_FIRST).includes(x.s) && { x: true }) })) });
const costOf = (x) => given(asRegear(x)).reduce((n, p) => n + (p.v ?? 0), 0);
const isOver = (x) => !!x.st && x.st !== "asked";
const STATE = { ok: "Approved already", open: "Ready already", wrong: "Ready already", taken: "Done already", no: "Declined before" };

function fightsHTML() {
  if (!connected()) return `<div class="em9">Connect your guild first, then its fights are listed here.<button class="btn primary" data-click="closeFights();guildTab('members')">Connect your guild</button></div>`;
  if (!albion.fights) return albion.state === "load" ? '<div class="em9" role="status">Getting the fights from the killboard</div>' : `<div class="em9 wrn">The killboard gave no fights right now. <button class="btn" data-click="hallAgain();closeFights()">Try again</button></div>`;
  const list = albion.fights.filter((f) => f.ours.some((p) => p.deaths));
  if (!list.length) return '<div class="em9">Nobody of your guild died in its last fights.</div>';
  const some = view.more ? list : list.slice(0, FIGHTS);
  return `<div class="fl11">${some.map((f) => {
    const lost = f.ours.reduce((n, p) => n + p.deaths, 0);
    const given = guild.doc.rg.filter((r) => r.d?.b === f.id).length;
    return `<button class="fr11" data-click="pickFight(${+f.id})"><span><b>${esc(f.enemy ? `Against ${f.enemy}` : "Unknown enemy")}</b><small>${since(Date.parse(f.startTime))} ago, ${fmtInt(f.players)} players, ${fmtInt(f.ours.length)} of you</small></span><span><b class="num">${fmtInt(lost)}</b><small>${lost === 1 ? "death" : "deaths"}</small></span><small>${given ? `${fmtInt(given)} on your list` : ""}</small><span class="ms">chevron_right</span></button>`;
  }).join("")}</div>${list.length > some.length ? '<button class="btn" data-click="moreFights()">Show older fights</button>' : ""}`;
}
function deathHTML(x) {
  const { d, p } = x;
  const on = view.sel.has(d.e);
  const r = asRegear(x);
  const says = isOver(x) ? STATE[x.st] : (doubtsOf(guild.doc, r, Date.now())[0] ?? (x.st === "asked" ? "Asked for" : ""));
  return `<button class="rw11 ${on ? "sel" : ""}" role="checkbox" aria-checked="${on}" ${isOver(x) || !given(r).length ? "disabled" : ""} data-click="pickDeath(${+d.e})"><span class="cb11"><span class="ms">check</span></span><span class="wh11"><span><b class="nm11">${esc(d.n)}</b><small>${says ? `<i class="${isOver(x) || x.st ? "" : "wrn"}">${esc(says)}</i>` : `Killed by ${esc(d.by)}`}</small></span></span><span class="ip11"><b class="num">${fmtInt(d.ip)}</b><small>${d.kip ? `vs ${fmtInt(d.kip)}` : "IP"}</small></span><span class="pc11">${given({ p: r.p }).slice(0, 7).map((y) => `<span title="${esc(`${nameOf(y.k)}${y.q > 1 ? `, ${qualityOf(y.q)}` : ""}`)}">${pic(y.k, y.q, 80)}</span>`).join("")}</span><span class="vl11"><b class="num">${fmt(costOf(x))}</b></span></button>`;
}
function deathsHTML() {
  if (view.error) return `<div class="em9 wrn" role="status">${esc(view.error)}<button class="btn" data-click="pickFight(${+view.fight.id})">Try again</button></div>`;
  if (!view.deaths) return '<div class="em9" role="status">Reading every kill of the fight</div>';
  if (!view.deaths.length) return '<div class="em9">The killboard shows no death of your guild in this fight.</div>';
  const some = view.deaths.filter((x) => view.sel.has(x.d.e));
  const free = view.deaths.filter((x) => !isOver(x));
  return `${view.complete ? "" : '<p class="wrn">The killboard did not give every kill of this fight. Try again later for the rest.</p>'}<div class="fd11">${view.deaths.map(deathHTML).join("")}</div>
    <footer class="ff11">${free.length ? `<button class="tl8" data-click="pickDeaths(${some.length < free.length})">${some.length < free.length ? "Choose all" : "Choose none"}</button>` : ""}<span class="num">${some.length ? `${fmt(some.reduce((n, x) => n + costOf(x), 0))} to replace` : ""}</span><button class="btn primary" ${some.length && !view.busy ? "" : "disabled"} data-click="giveFight()">${view.busy ? "Approving" : `Approve ${some.length ? plural(some.length, "regear") : "regears"}`}</button></footer>`;
}
function draw() {
  const el = $("#fight9");
  if (!el || !guild.info) return;
  const { scrollTop } = el;
  const f = view.fight;
  el.innerHTML = `<div class="aq9 wi11"><button class="cl9" data-click="closeFights()" aria-label="Close"><span class="ms">close</span></button>
    <h2>${f ? esc(f.enemy ? `Fight against ${f.enemy}` : "This fight") : "Which fight?"}</h2><p>${f ? `${since(Date.parse(f.startTime))} ago. Everybody is chosen but those your rules mark.` : "Everybody who died in it is listed, and you give all of them their regear at once."}</p>
    ${f ? '<div class="ot9"><button class="tl8" data-click="backFight()">Another fight</button></div>' : ""}${f ? deathsHTML() : fightsHTML()}</div>`;
  el.scrollTop = scrollTop;
}
async function pick(id) {
  const fight = albion.fights?.find((f) => f.id === id);
  if (!fight) return;
  const mine = ++turn;
  Object.assign(view, FRESH, { fight });
  view.sel.clear();
  draw();
  try {
    const answer = guild.info.example ? exampleFight(id) : await api.fight(ui.region, id);
    if (mine !== turn || !picksFight()) return;
    const known = new Map(guild.doc.rg.filter((r) => r.d).map((r) => [r.d.e, r.st]));
    const deaths = answer.deaths.map((x) => ({ ...x, st: known.get(x.d.e) ?? x.st }));
    Object.assign(view, { deaths, enemy: answer.enemy, complete: answer.complete });
    view.sel = new Set(deaths.filter((x) => !isOver(x) && !doubtsOf(guild.doc, asRegear(x), Date.now()).length).map((x) => x.d.e));
  } catch (error) {
    if (mine !== turn || !picksFight()) return;
    view.error = error.message;
  }
  draw();
}
async function give() {
  if (view.busy || !view.sel.size) return;
  const { fight, enemy } = view;
  const chosen = view.deaths.filter((x) => view.sel.has(x.d.e));
  view.busy = true;
  draw();
  const list = () => chosen.map(({ d, p }) => ({ d, p, u: guild.info.members.find((m) => m.name.toLowerCase() === d.n.toLowerCase())?.id }));
  const done = await act("fight", guild.info.example ? { list: list(), pl: `Fight against ${enemy}` } : { battle: fight.id, events: chosen.map((x) => x.d.e) });
  view.busy = false;
  if (!ui.root) return;
  if (!done) return void pick(fight.id);
  closeStage("fight9");
  showApproved();
  hall.draw();
}

register({
  openFights() {
    if (!canEdit()) return;
    Object.assign(view, FRESH);
    view.sel.clear();
    openStage("fight9", "Regears for a whole fight");
    draw();
  },
  closeFights: () => closeStage("fight9"),
  backFight,
  moreFights() {
    view.more = true;
    draw();
  },
  pickFight: (id) => void pick(id),
  pickDeath(e) {
    if (!view.sel.delete(e)) view.sel.add(e);
    draw();
  },
  pickDeaths(on) {
    view.sel = new Set(on ? view.deaths.filter((x) => !isOver(x) && given(asRegear(x)).length).map((x) => x.d.e) : []);
    draw();
  },
  giveFight: () => void give()
});
