// Battle trophies: the drawer with the player's own kills and the ranking of everybody's, one kill
// up close, linking a character, and the pictures that hang on the island in 3D.
import { api, signedIn } from "../core/api.js";
import { ago, esc, fmt, fmtInt, icon } from "../core/format.js";
import { inGuild, is3dOn, ui } from "../core/state.js";
import { EXAMPLES, TIERS, loadTrophies, tierOf, trophies, unlinkFighter, verifyFighter, watchTrophies } from "../core/trophies.js";
import { register } from "./actions.js";
import { renderIns } from "./app.js";
import { $, closeDr, inf, layer, later, more, openDr, secI, toast } from "./kit.js";
import { REGION, onReader, readerSays } from "./live.js";
import { finderHTML, watchFinder } from "./who.js";

/** What is open: "mine" or "top"; the ranking's range and lists; the example on the island; whether another character is being linked. */
const view = { tab: "mine", range: "week", top: {}, error: "", example: false, change: false };

const best = (list) => [...list].sort((a, b) => b.fame - a.fame);
const own = () => (ui.visit ? (ui.visit.d.hall ?? []) : view.example ? EXAMPLES : trophies.kills);
const day = (kill) => new Date(kill.at).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });

// ---- on the island

const drawn = new Map();
/** The picture on the easel, drawn once. */
function picture(kill) {
  if (!drawn.has(kill.eid)) drawn.set(kill.eid, card(kill));
  return drawn.get(kill.eid);
}
function card(kill) {
  const tier = tierOf(kill);
  const c = document.createElement("canvas");
  c.width = 640;
  c.height = 430;
  const g = c.getContext("2d");
  const text = (str, x, y, font, color, align = "left") => {
    g.font = `${font} Inter, system-ui`;
    g.fillStyle = color;
    g.textAlign = align;
    g.fillText(str, x, y);
  };
  g.fillStyle = "#17181b";
  g.fillRect(0, 0, 640, 430);
  g.fillStyle = tier.color;
  g.fillRect(0, 0, 640, 12);
  g.font = "300px 'Material Symbols Outlined'";
  g.globalAlpha = 0.12;
  g.textAlign = "center";
  g.fillText("swords", 480, 370);
  g.globalAlpha = 1;
  text(tier.name, 36, 70, "600 30px", tier.color);
  text(kill.eid < 0 ? "Example" : day(kill), 604, 70, "500 24px", "rgba(255,255,255,.6)", "right");
  text(kill.victim.n.slice(0, 18), 36, 170, "600 62px", "#fff");
  text(`${kill.victim.g ? `[${kill.victim.g}] ` : ""}IP ${fmtInt(kill.victim.ip)}`.slice(0, 40), 36, 216, "500 28px", "rgba(255,255,255,.7)");
  text(`${fmt(kill.fame)} fame`, 36, 372, "600 70px", "#fff");
  return c.toDataURL("image/jpeg", 0.85);
}
/** What hangs on the island in the 3D view, the best first; null where there is no hall (the guild's). */
export const hallList = () => (inGuild() ? null : best(own()).map((k) => ({ id: String(k.eid), color: tierOf(k).color, img: picture(k) })));

const sync3d = () => is3dOn() && ui.view.sync();

// ---- the drawer

/** Behind the name of a character our program saw on its own island. */
const SURE = ' <span class="ms ok9" title="Confirmed with the game">check</span>';
const tierDot = (tier) => `<i class="td9" style="background:${tier.color}"></i>`;
function trophyCard(kill, i) {
  const tier = tierOf(kill);
  const gear = kill.gear.slice(0, 4).map((id) => `<img src="${icon(esc(id), 64)}" alt="" loading="lazy">`).join("");
  return `<button class="tr9" style="--tier:${tier.color}" data-click="openKill(${+kill.eid})"><span class="tr9-h"><b>${tier.name}</b><em>#${i + 1}</em></span><span class="tr9-g">${gear}</span><b>${esc(kill.victim.n)}</b><small>${fmt(kill.fame)} fame${kill.worth ? `, ${fmt(kill.worth)} silver` : ""}</small></button>`;
}
const grid = (list) => `<div class="tg9">${best(list).map(trophyCard).join("")}</div>`;
const counts = (list) => `<div class="tc9">${TIERS.map((t) => [t, list.filter((k) => tierOf(k) === t).length]).map(([t, n]) => `<span title="From ${fmt(t.from)} fame">${tierDot(t)}${t.name}<b>${n}</b></span>`).join("")}</div>`;

const HELP = `<dl class="hw9">
  <dt>Where do the kills come from?</dt><dd>From Albion's public killboard. It is there a few minutes after the fight, and here at our next look.</dd>
  <dt>Why do I see nothing yet?</dt><dd>It takes a moment: usually 10 to 20 minutes after a fight. Right after you enter your name we ask for your kills of the last two months. When the killboard is slow or down we keep trying by ourselves.</dd>
  <dt>Do I have to do anything?</dt><dd>No. We look for new kills when you open Islands, every 10 minutes while you are here, and once a day otherwise.</dd>
  <dt>Which ones stay?</dt><dd>Your 24 best by kill fame. The best six hang on your island. Legendary starts at 1m fame, Gold at 250k, Silver at 75k.</dd>
  <dt>Who sees them?</dt><dd>Everyone in the ranking, like on Albion's killboard, and visitors of your island.</dd>
  <dt>Do I need to connect the game?</dt><dd>No, the name is enough. By connecting it you can confirm once that the character is yours: then nobody else can link it while you play here, and it gets a check in the ranking.</dd>
</dl>`;

function linkForm() {
  if (!signedIn()) return '<div><div class="sub8">Sign in to collect your kills. They are kept with your account.</div><a class="btn wide" href="/login?next=/islands">Sign in</a></div>';
  return `<div>${secI(`${view.change ? "Link another character" : "Link your character"} ${inf("We look on all three servers. The same name can be another player there, so check the guild. One character per server.")}`)}<div class="fd9">${finderHTML()}</div>${view.change ? '<button class="tl8" data-click="changeMe(false)">Keep the one I have</button>' : ""}</div>`;
}
function fighterHTML() {
  const { fighter: f } = trophies;
  const { on, server } = readerSays();
  const facts = [REGION[ui.region], f.guild && esc(f.guild), f.checked && `checked ${ago(f.checked)}`].filter(Boolean).join(", ");
  const confirm = f.sure
    ? ""
    : `<div class="rl9"><button class="tg8" data-click="openReader()"><span><b>Confirm that it is you</b><small>${on ? (server && server !== ui.region ? `The game says you play on ${REGION[server]}` : `Step onto your island with ${esc(f.name)}`) : "Optional, by connecting the game once"}</small></span><span class="ms">chevron_right</span></button>${inf("After that nobody else can link this character while you play here, and it gets a check in the ranking.")}</div>`;
  return `<div class="nx"><div><b>${esc(f.name)}${f.sure ? SURE : ""}</b><small>${facts}</small></div><button class="btn" data-click="changeMe(true)">Change</button></div>${confirm}`;
}
const clock = (ms) => new Date(ms).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });
/** Says at the end of the list that kills need a while, so nobody thinks it is broken. */
function patience() {
  const { fighter, next } = trophies;
  if (!fighter.checked) return "<b>Nothing here yet? That is normal.</b> Albion's killboard has not answered so far. We keep asking by ourselves, and your kills land here within about 10 to 30 minutes.";
  return `<b>A new kill is not here right away.</b> It lands here by itself, usually 10 to 20 minutes after the fight.${next > Date.now() ? ` We look again at ${clock(next)}.` : ""}`;
}
function mineHTML() {
  if (ui.visit) return own().length ? counts(own()) + grid(own()) : '<div class="sub8">No trophies here yet.</div>';
  const { fighter, kills, error, known, linking } = trophies;
  if (linking) return `<div class="nx"><div><b>Getting the kills of ${esc(linking)}</b><small>Straight from Albion's killboard</small></div></div><div class="red9" role="status"><b>One moment.</b> This can take up to a minute. You can close this, it goes on by itself.</div>`;
  if (signedIn() && !known) return `<div class="sub8 ${error ? "wrn" : ""}">${error ? esc(error) : "Loading"}</div>`;
  if (fighter && !view.change)
    return `${fighterHTML()}${kills.length ? counts(kills) + grid(kills) : `<div class="sub8">${fighter.checked ? "No kills in the last two months." : "Waiting for Albion's killboard."}</div>`}<div class="red9" role="status">${patience()}</div>${more("How it works", `${HELP}<button class="tl8 rm" data-click="unlinkMe()">Unlink ${esc(fighter.name)}</button>`)}`;
  if (view.change) return linkForm();
  return `<div>${secI(`This is how it looks ${inf("Made-up kills. Yours take their place once your character is linked. Click one to see it up close.")}`)}<img class="tp9" src="/picture/islands/trophies.webp" width="960" height="440" alt="Four trophies on easels in front of the hall on an island" loading="lazy">${grid(EXAMPLES)}${is3dOn() ? `<button class="btn wide" data-click="hallExample(${!view.example})">${view.example ? "Take the examples down" : "Show them on my island"}</button>` : ""}</div>${linkForm()}${more("How it works", HELP)}`;
}

function topHTML() {
  const rows = view.top[view.range];
  const range = `<div class="seg fill">${[["week", "Last 7 days"], ["all", "All time"]].map(([k, l]) => `<button class="${view.range === k ? "on" : ""}" data-click="topRange('${k}')">${l}</button>`).join("")}</div>`;
  if (!rows) return `${range}<div class="sub8 ${view.error ? "wrn" : ""}">${view.error ? esc(view.error) : "Loading"}</div>`;
  const me = trophies.fighter?.name;
  const lines = rows.map((k, i) => `<button class="ln rk9 ${k.killer.n === me ? "me" : ""}" data-click="openKill(${+k.eid})"><span class="num rt">${i + 1}</span><span class="tx"><b>${tierDot(tierOf(k))}${esc(k.killer.n)}${k.killer.sure ? SURE : ""}</b><small>beat ${esc(k.victim.n)}, ${day(k)}</small></span><b class="num">${fmt(k.fame)}</b><span class="ms">chevron_right</span></button>`);
  return `${range}${rows.length ? `<div class="lst">${lines.join("")}</div>` : '<div class="sub8">Nobody is in here yet. Link your character and be the first.</div>'}<div class="sub8">Kills of players who linked their character, by kill fame, up to three each. Updated every half hour.</div>`;
}

function drawHall() {
  const again = $("#drawer.show .hld");
  const top = again ? $("#drawer").scrollTop : 0;
  const tabs = ui.visit ? "" : `<div class="seg fill">${[["mine", "My trophies"], ["top", "Best kills"]].map(([k, l]) => `<button class="${view.tab === k ? "on" : ""}" data-click="hallTab('${k}')">${l}</button>`).join("")}</div>`;
  openDr(`<div class="dr-h hld"><div><div class="t">Battle trophies</div><div class="s">${ui.visit ? `The best kills of ${esc(ui.visit.d.n)}.` : "Your best kills, straight from Albion's killboard."}</div></div><button class="x" data-click="closeDr()" title="Close"><span class="ms">close</span></button></div>${tabs}${ui.visit || view.tab === "mine" ? mineHTML() : topHTML()}`);
  $("#drawer").scrollTop = top;
}
const open = () => !!$("#drawer.show .hld");
/** Draws the open drawer again, also while a name is being typed. */
function refresh() {
  if (!open()) return;
  const typing = document.activeElement?.id === "whoName" ? document.activeElement.selectionStart : null;
  drawHall();
  if (typing === null) return;
  $("#whoName")?.focus();
  $("#whoName")?.setSelectionRange(typing, typing);
}

/** Opens the drawer; from a click on a picture on the island, that kill. */
export function openHall(focus) {
  view.change = false;
  if (focus) view.tab = "mine";
  drawHall();
  if (focus) openKill(+focus);
}
async function loadTop() {
  const { range } = view;
  if (view.top[range]) return;
  view.error = "";
  try {
    view.top[range] = (await api.bestKills(ui.region, range)).rows;
  } catch (error) {
    view.error = error.message;
  }
  refresh();
}

// ---- one kill

const closeBox = () => $("#exv")?.classList.remove("show");
function openKill(eid) {
  const kill = [...own(), ...EXAMPLES, ...Object.values(view.top).flat()].find((k) => k.eid === eid);
  if (!kill) return;
  const tier = tierOf(kill);
  const side = (p) => `<b>${esc(p.n)}</b><span>${p.g ? `[${esc(p.g)}] ` : ""}IP ${fmtInt(p.ip)}</span>`;
  const when = new Date(kill.at).toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short" });
  const links = [
    kill.eid > 0 ? `<a class="btn" href="https://albiononline.com/killboard/kill/${+kill.eid}" target="_blank" rel="noopener">Open on the killboard</a>` : "",
    kill.isle && !ui.visit ? `<button class="btn" data-click="closeBox();visitIsland('${esc(kill.isle)}')">Visit ${esc(kill.killer.n)}'s island</button>` : ""
  ].join("");
  const el = layer("exv", "exv");
  el.innerHTML = `<div class="exv-bg" data-click="closeBox()"></div><div class="exv-c kill" style="--tier:${tier.color}"><div class="exv-h"><b>${tierDot(tier)}${kill.eid < 0 ? "Example: " : ""}${tier.name} trophy</b><button class="x" data-click="closeBox()" title="Close"><span class="ms">close</span></button></div>
    <div class="vs"><div class="side k"><small>Killer</small>${side(kill.killer)}</div>${kill.killer.w ? `<img src="${icon(esc(kill.killer.w), 96)}" alt="">` : '<span class="ms">swords</span>'}<div class="side v"><small>Victim</small>${side(kill.victim)}</div></div>
    <div class="exv-fame"><b>${fmtInt(kill.fame)}</b><small>kill fame, ${kill.group > 1 ? `${kill.group} players` : "solo"}, ${when}</small></div>
    ${kill.gear.length ? `<div class="sec"><span>What they wore</span><span>${kill.worth ? `${fmt(kill.worth)} silver` : ""}</span></div><div class="slots">${kill.gear.map((i) => `<div class="slot"><img src="${icon(esc(i), 96)}" alt="" loading="lazy"></div>`).join("")}</div>` : ""}
    ${links ? `<div class="rb9">${links}</div>` : ""}</div>`;
  void el.offsetWidth; // fades in from nothing
  el.classList.add("show");
}

// ---- news

/** New kills land on the island; the best of them rises in front of the hall. */
function news(fresh) {
  if (!ui.root) return;
  if (trophies.fighter) view.example = false;
  refresh();
  void confirmMe();
  if (ui.visit) return;
  renderIns();
  sync3d();
  if (!fresh.length) return;
  const top = best(fresh)[0];
  const rank = best(trophies.kills).indexOf(top) + 1;
  if (is3dOn() && rank <= 6 && !open()) ui.view.hallUnveil(String(top.eid));
  later(() => toast(`<b>New trophy.</b> ${esc(top.victim.n)}, ${fmt(top.fame)} fame, your number ${rank}.${fresh.length > 1 ? ` And ${fresh.length - 1} more.` : ""}`, 7000), 900);
}

let tried = "";
/** The game shows a character on its own island: when it is the linked one, that is settled. */
async function confirmMe() {
  const { who, server } = readerSays();
  const { fighter } = trophies;
  const key = `${ui.region}|${fighter?.name}|${who}`;
  if (!fighter || fighter.sure || !who || server !== ui.region || tried === key) return;
  tried = key;
  try {
    if (!(await verifyFighter(who)) || !ui.root) return;
    refresh();
    toast(`<b>Confirmed.</b> ${esc(fighter.name)} is yours.`, 6000);
  } catch {
    tried = ""; // the next word from the game tries again
  }
}
/** Resolves once the server said who is linked (or did not answer). */
export function startHall() {
  watchTrophies(news);
  watchFinder((linked) => {
    if (linked) Object.assign(view, { change: false, example: false });
    refresh();
  });
  onReader(() => {
    refresh();
    void confirmMe();
  });
  return loadTrophies();
}
export function resetHall() {
  Object.assign(view, { tab: "mine", range: "week", top: {}, error: "", example: false, change: false });
  tried = "";
  drawn.clear();
}

register({
  openHall: () => openHall(),
  openKill,
  closeBox,
  hallTab(tab) {
    view.tab = tab;
    drawHall();
    if (tab === "top") void loadTop();
  },
  topRange(range) {
    view.range = range;
    drawHall();
    void loadTop();
  },
  hallExample(on) {
    view.example = on;
    sync3d();
    if (on && is3dOn()) {
      closeDr();
      ui.view.hallUnveil(String(EXAMPLES[0].eid));
      toast("<b>Examples.</b> Click one to look closer. They are only on your screen.", 7000);
    } else refresh();
  },
  changeMe(on) {
    view.change = on;
    refresh();
  },
  unlinkMe: () => {
    if (!confirm("Unlink this character? Its trophies leave your island and the ranking.")) return;
    unlinkFighter().catch((error) => ui.root && toast(esc(error.message), 6000));
  }
});
