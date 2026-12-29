// Battle trophies: a hall of honour over the island (engine/gallery.js) where the light falls on one kill and
// the others hang beside it and in a list below, the player's own or the best of everybody; linking a character; the pictures that hang on the island in 3D.
import { api, signedIn } from "../core/api.js";
import { ago, esc, fmt, fmtInt, icon } from "../core/format.js";
import { inGuild, is3dOn, ui } from "../core/state.js";
import { EXAMPLES, TIERS, loadTrophies, tierOf, trophies, unlinkFighter, verifyFighter, watchTrophies, withOwn } from "../core/trophies.js";
import { register } from "./actions.js";
import { renderIns } from "./app.js";
import { $, inf, later, more, runNumbers, toast } from "./kit.js";
import { REGION, onReader, readerSays } from "./live.js";
import { closeStage, furnish, openStage } from "./stage.js";
import { finderHTML, watchFinder } from "./who.js";

/** What is open: "mine" or "top"; the kill shown large (its number); the ranking's range, lists and when they came; the example on the island; whether another character is being linked. */
const FRESH = { tab: "mine", eid: null, range: "week", picked: false, top: {}, at: {}, error: "", example: false, change: false };
const view = structuredClone(FRESH);
/** The ranking is asked for again after this long. */
const TOP_FRESH_MS = 60_000;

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

// ---- the page

/** Behind the name of a character our program saw on its own island. */
const SURE = ' <span class="ms ok9" title="Confirmed with the game">check</span>';
const tierDot = (tier) => `<i class="td9" style="background:${tier.color}"></i>`;
/** What hangs over the plinth: the weapon it was done with. */
const weaponImg = (kill) => (kill.killer.w ? `<img src="${icon(esc(kill.killer.w), 217)}" alt="">` : '<span class="ms">swords</span>');
/** The kill the light falls on: who, how much, with what. */
function heroHTML(kill, i, n) {
  const tier = tierOf(kill);
  const mine = view.tab === "mine";
  const you = mine && !ui.visit;
  const who = you ? "You beat" : `${esc(kill.killer.n)}${kill.killer.sure ? SURE : ""} beat`;
  const facts = [
    [`<span data-n="${+kill.fame}" data-key="fame">${fmtInt(kill.fame)}</span>`, "Kill fame"],
    [kill.worth ? `<span data-n="${+kill.worth}" data-key="worth" data-as="short">${fmt(kill.worth)}</span>` : "–", "Silver destroyed"],
    [kill.group > 1 ? `${kill.group} players` : "Solo", "Fought"],
    [`${fmtInt(kill.killer.ip)}<i> vs ${fmtInt(kill.victim.ip)}</i>`, "Item power"]
  ];
  const links = [
    kill.eid > 0 ? `<a class="btn" href="https://albiononline.com/killboard/kill/${+kill.eid}" target="_blank" rel="noopener">Open on the killboard</a>` : "",
    kill.isle && !you && !ui.visit ? `<button class="btn" data-click="closeHall();visitIsland('${esc(kill.isle)}')">Visit ${esc(kill.killer.n)}'s island</button>` : ""
  ].join("");
  const step = (by, name, sign, off) => `<button class="nx9 ${by < 0 ? "l" : "r"}" data-click="nextKill(${by})" aria-label="${name}" ${off ? "disabled" : ""}><span class="ms">${sign}</span></button>`;
  return `<section class="hr9" style="--tier:${tier.color}" data-eid="${+kill.eid}">
    ${n > 1 ? step(-1, "The one before", "arrow_back", !i) + step(1, "The next one", "arrow_forward", i === n - 1) : ""}
    <div class="hr9-w">${weaponImg(kill)}</div>
    <div class="hr9-t"><small>${tier.name}<i>${kill.eid < 0 ? "Example" : `#${i + 1} of ${n}`}</i></small><p>${who}</p><h3>${esc(kill.victim.n)}</h3><p>${[kill.victim.g && esc(kill.victim.g), kill.eid < 0 ? "" : day(kill)].filter(Boolean).join(", ")}</p></div>
    <dl>${facts.map(([v, l]) => `<div><dd>${v}</dd><dt>${l}</dt></div>`).join("")}</dl>
    <div class="hr9-g"><small>What ${esc(kill.victim.n)} wore</small><div>${kill.gear.map((id) => `<img src="${icon(esc(id), 96)}" alt="" loading="lazy">`).join("")}</div></div>
    ${links ? `<nav>${links}</nav>` : ""}
  </section>`;
}
function trophyCard(kill, i) {
  const tier = tierOf(kill);
  const gear = kill.gear.slice(0, 4).map((id) => `<img src="${icon(esc(id), 64)}" alt="" loading="lazy">`).join("");
  return `<button class="tr9 ${kill.eid === shownKill()?.eid ? "on" : ""}" style="--tier:${tier.color}" data-click="openKill(${+kill.eid})"><span class="tr9-h"><b>${tier.name}</b><em>#${i + 1}</em></span><span class="tr9-g">${gear}</span><b>${esc(kill.victim.n)}</b><small><span>${fmt(kill.fame)} fame</span>${kill.worth ? `<span>${fmt(kill.worth)} silver</span>` : ""}</small></button>`;
}
const grid = (list) => `<div class="tg9">${best(list).map(trophyCard).join("")}</div>`;
const counts = (list) => `<div class="tc9">${TIERS.map((t) => [t, list.filter((k) => tierOf(k) === t).length]).map(([t, n]) => `<span title="From ${fmt(t.from)} fame">${tierDot(t)}${t.name}<b>${n}</b></span>`).join("")}</div>`;
/** The ranking as it is shown, with the player's own kills of this moment; null while it loads. */
const topRows = () => view.top[view.range] && withOwn(view.top[view.range], trophies, view.range);
/** The kills on the open tab, the best first. */
function listed() {
  if (view.tab === "top" && !ui.visit) return topRows() ?? [];
  const kills = own();
  return best(kills.length || ui.visit || trophies.fighter ? kills : EXAMPLES);
}
/** The kill shown large: the one picked, else the best. */
function shownKill() {
  const list = listed();
  return list.find((k) => k.eid === view.eid) ?? list[0] ?? null;
}

const HELP = `<dl class="hw9">
  <dt>Where do the kills come from?</dt><dd>From Albion's public killboard. It is there a few minutes after the fight, and here at our next look.</dd>
  <dt>Why do I see nothing yet?</dt><dd>It takes a moment: usually 10 to 20 minutes after a fight. Right after you enter your name we ask for your kills of the last two months. When the killboard is slow or down we keep trying by ourselves.</dd>
  <dt>Do I have to do anything?</dt><dd>No. We look for new kills when you open Islands, every 10 minutes while you are here, and once a day otherwise.</dd>
  <dt>Which ones stay?</dt><dd>Your 24 best by kill fame. The best six hang on your island. Legendary starts at 1m fame, Gold at 250k, Silver at 75k.</dd>
  <dt>Who sees them?</dt><dd>Everyone in the ranking, like on Albion's killboard, and visitors of your island.</dd>
  <dt>Do I need to connect the game?</dt><dd>No, the name is enough. By connecting it you can confirm once that the character is yours: then nobody else can link it while you play here, and it gets a check in the ranking.</dd>
</dl>`;

function linkForm() {
  if (!signedIn()) return '<div class="lk9"><div><b>Hang up your own kills</b><small>Sign in, they are kept with your account.</small></div><a class="btn primary" href="/login?next=/islands">Sign in</a></div>';
  return `<div class="lk9"><div><b>${view.change ? "Link another character" : "Hang up your own kills"}</b><small>Your character's name is enough. The same name can be another player on another server, so check the guild.</small></div><div class="fd9">${finderHTML()}${view.change ? '<button class="tl8" data-click="changeMe(false)">Keep the one I have</button>' : ""}</div></div>`;
}
function fighterHTML() {
  const { fighter: f } = trophies;
  const { on, server } = readerSays();
  const facts = [REGION[ui.region], f.guild && esc(f.guild), f.checked && `checked ${ago(f.checked)}`].filter(Boolean).join(", ");
  const confirm = f.sure
    ? ""
    : `<span><button class="tl8" data-click="closeHall();openReader()">${on ? (server && server !== ui.region ? `The game says you play on ${REGION[server]}` : `Step onto your island with ${esc(f.name)} to confirm it`) : "Confirm that it is you"}</button>${inf("Optional, by connecting the game once. After that nobody else can link this character while you play here, and it gets a check in the ranking.")}</span>`;
  return `<div class="me9"><span><b>${esc(f.name)}${f.sure ? SURE : ""}</b> ${facts}</span><button class="tl8" data-click="changeMe(true)">Change</button>${confirm}</div>`;
}
const clock = (ms) => new Date(ms).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });
/** Says at the end of the list that kills need a while, so nobody thinks it is broken. */
function patience() {
  const { fighter, next } = trophies;
  if (!fighter.checked) return "<b>Nothing here yet? That is normal.</b> Albion's killboard has not answered so far. We keep asking by ourselves, and your kills land here within about 10 to 30 minutes.";
  return `<b>A new kill is not here right away.</b> It lands here by itself, usually 10 to 20 minutes after the fight.${next > Date.now() ? ` We look again at ${clock(next)}.` : ""}`;
}
const hero = () => {
  const kill = shownKill();
  return kill ? heroHTML(kill, listed().indexOf(kill), listed().length) : "";
};
function mineHTML() {
  if (ui.visit) return own().length ? hero() + counts(own()) + grid(own()) : '<div class="no9">No trophies here yet.</div>';
  const { fighter, kills, error, known, linking } = trophies;
  if (linking) return `<div class="no9" role="status"><b>Getting the kills of ${esc(linking)}</b>Straight from Albion's killboard<div class="red9"><b>One moment.</b> This can take up to a minute. You can close this, it goes on by itself.</div></div>`;
  if (signedIn() && !known) return `<div class="no9 ${error ? "wrn" : ""}">${error ? esc(error) : "Loading"}</div>`;
  if (fighter && !view.change)
    return `${kills.length ? hero() : ""}${fighterHTML()}${kills.length ? counts(kills) + grid(kills) : `<div class="no9">${fighter.checked ? "No kills in the last two months." : "Waiting for Albion's killboard."}</div>`}<div class="red9" role="status">${patience()}</div>${more("How it works", `${HELP}<button class="tl8 rm" data-click="unlinkMe()">Unlink ${esc(fighter.name)}</button>`)}`;
  if (view.change) return linkForm();
  return `${hero()}${linkForm()}<div class="ex9"><span>Made-up kills, to show how it looks. Yours take their place.</span>${is3dOn() ? `<button class="tl8" data-click="hallExample(${!view.example})">${view.example ? "Take the examples down" : "Show them on my island"}</button>` : ""}</div>${grid(EXAMPLES)}${more("How it works", HELP)}`;
}

function topHTML() {
  const rows = topRows();
  const range = `<div class="rg9"><div class="seg">${[["week", "Last 7 days"], ["all", "All time"]].map(([k, l]) => `<button class="${view.range === k ? "on" : ""}" data-click="topRange('${k}')">${l}</button>`).join("")}</div><span>${REGION[ui.region]}, up to three kills a player</span></div>`;
  if (!rows) return `${range}<div class="no9 ${view.error ? "wrn" : ""}" role="status">${view.error ? `${esc(view.error)}<button class="btn" data-click="topRange('${view.range}')">Try again</button>` : "Loading"}</div>`;
  const me = trophies.fighter?.name;
  const now = shownKill();
  const lines = rows.map((k, i) => `<button class="ln tk9 ${k.killer.n === me ? "me" : ""} ${k === now ? "on" : ""}" style="--tier:${tierOf(k).color}" data-click="openKill(${+k.eid})"><span class="num rt">${i + 1}</span><img src="${icon(esc(k.killer.w || k.gear[0] || "T4_MAIN_SWORD"), 64)}" alt="" loading="lazy"><span class="tx"><b>${esc(k.killer.n)}${k.killer.sure ? SURE : ""}</b><small>beat ${esc(k.victim.n)}, ${day(k)}</small></span><b class="num">${fmt(k.fame)}</b></button>`);
  const none = view.range === "week" ? `Nobody has a kill in the last 7 days yet.<button class="btn" data-click="topRange('all')">Show all time</button>` : "Nobody is in here yet. Link your character under My trophies and be the first.";
  return `${rows.length ? `${hero()}${range}<div class="tl9b">${lines.join("")}</div>` : `${range}<div class="no9">${none}</div>`}<div class="ex9"><span>Kills of players who linked their character here, by kill fame.${me ? " Yours are in as soon as they are under My trophies." : ""}</span></div>`;
}

/** The kill in the light now: its entrance only plays when it changes. */
let stood = null;
/** The hall in 3D (engine/gallery.js); null while it loads and without WebGL. */
let room = null;
const numbers = new Map();
/** A weapon over its plinth; a click walks to it. */
function hung(kill) {
  const b = document.createElement("button");
  b.className = "wp9";
  b.tabIndex = -1; // the arrows and the list below do the same
  b.dataset.click = `openKill(${+kill.eid})`;
  b.innerHTML = weaponImg(kill);
  return b;
}
/** Without a kill in the light (loading, linking another character) the niches are empty. */
function walkTo() {
  const list = $("#hall9 .hr9") ? listed() : [];
  room?.show(list.map((k) => ({ key: String(k.eid), color: tierOf(k).color, node: () => hung(k) })), list.indexOf(shownKill()));
}
function drawHall() {
  const el = $("#hall9");
  if (!el) return;
  const { scrollTop } = el;
  const tabs = ui.visit ? "" : `<div class="seg" role="tablist">${[["mine", "My trophies"], ["top", "Best kills"]].map(([k, l]) => `<button role="tab" aria-selected="${view.tab === k}" class="${view.tab === k ? "on" : ""}" data-click="hallTab('${k}')">${l}</button>`).join("")}</div>`;
  el.querySelector(".wd9").innerHTML = `<button class="cl9" data-click="closeHall()" aria-label="Close"><span class="ms">close</span></button>
    <div class="hl9"><header><div><h2>Battle trophies</h2><small>${ui.visit ? `The best kills of ${esc(ui.visit.d.n)}` : "Straight from Albion's killboard"}</small></div>${tabs}</header>${ui.visit || view.tab === "mine" ? mineHTML() : topHTML()}</div>`;
  const large = $("#hall9 .hr9");
  el.style.setProperty("--tier", large?.style.getPropertyValue("--tier") || "transparent");
  large?.classList.toggle("in", large.dataset.eid !== stood);
  if (large && large.dataset.eid !== stood) runNumbers(large, numbers, el.classList.contains("enter") ? 1500 : 200);
  stood = large?.dataset.eid ?? null;
  walkTo();
  el.scrollTop = scrollTop;
}
const open = () => !!$("#hall9");
/** Draws the open page again, also while a name is being typed. */
function refresh() {
  if (!open()) return;
  const typing = document.activeElement?.id === "whoName" ? document.activeElement.selectionStart : null;
  drawHall();
  if (typing === null) return;
  $("#whoName")?.focus();
  $("#whoName")?.setSelectionRange(typing, typing);
}

/** Opens the page; from a click on a picture on the island, with that kill. */
export function openHall(focus) {
  Object.assign(view, { change: false, eid: focus ? +focus : null });
  if (focus) view.tab = "mine";
  stood = null;
  if (!open()) {
    numbers.clear();
    const el = openStage("hall9", "Battle trophies", { full: true });
    el.classList.add("enter");
    later(() => el.classList.remove("enter"), 3200);
    void furnish(el, async (host) => (await import("../engine/gallery.js")).openGallery(host)).then((made) => {
      room = made;
      walkTo();
    });
  }
  drawHall();
  if (view.tab === "top") void loadTop();
}
export function closeHall() {
  room = null;
  closeStage("hall9");
}
/** Loads the ranking, again when the one there is old. A quiet week shows all time instead of an empty page. */
async function loadTop() {
  const { range } = view;
  if (view.top[range] && Date.now() - view.at[range] < TOP_FRESH_MS) return;
  const { region } = ui;
  view.error = "";
  try {
    const { rows } = await api.bestKills(region, range);
    if (region !== ui.region || !ui.root) return;
    view.top[range] = rows;
    view.at[range] = Date.now();
  } catch (error) {
    if (region !== ui.region || !ui.root) return;
    if (!view.top[range]) view.error = error.message; // an older list is better than none
  }
  if (view.range === range && range === "week" && !view.picked && !view.error && !topRows().length) {
    view.range = "all";
    void loadTop();
  }
  refresh();
}

/** Shows a kill large. */
function openKill(eid) {
  if (!listed().some((k) => k.eid === eid)) return;
  view.eid = eid;
  drawHall();
  $("#hall9")?.scrollTo({ top: 0, behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
}
/** The next or the one before, with the arrow keys; false when the page is not open. */
export function stepKill(by) {
  if (!open()) return false;
  const list = listed();
  const next = list[list.indexOf(shownKill()) + by];
  if (next) {
    view.eid = next.eid;
    refresh();
  }
  return true;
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
/** The program said something new. */
function heard() {
  refresh();
  void confirmMe();
}
/** Resolves once the server said who is linked (or did not answer). */
export function startHall() {
  watchTrophies(news);
  watchFinder((linked) => {
    if (linked) {
      Object.assign(view, { change: false, example: false, eid: null, at: {} });
      if (open() && view.tab === "top") void loadTop();
    }
    refresh();
  });
  onReader(heard);
  return loadTrophies();
}
export function resetHall() {
  room = null;
  Object.assign(view, structuredClone(FRESH));
  tried = "";
  drawn.clear();
}

register({
  openHall: () => openHall(),
  closeHall,
  openKill,
  nextKill: (by) => void stepKill(by),
  hallTab(tab) {
    Object.assign(view, { tab, eid: null });
    drawHall();
    if (tab === "top") void loadTop();
  },
  topRange(range) {
    Object.assign(view, { range, picked: true, eid: null });
    drawHall();
    void loadTop();
  },
  hallExample(on) {
    view.example = on;
    sync3d();
    if (on && is3dOn()) {
      closeHall();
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
