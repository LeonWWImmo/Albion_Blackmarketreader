// Who the player is in game: the character's name and the server it is on. The same name can belong to
// a different player on every server, so the killboards of all of them are asked and the player picks
// the one with their guild. Asked once on the first visit (never a must), in the settings and in Battle trophies.
import { api, signedIn } from "../core/api.js";
import { esc, fmt } from "../core/format.js";
import { S, chOf, save, ui } from "../core/state.js";
import { linkFighter, trophies } from "../core/trophies.js";
import { register } from "./actions.js";
import { renderIns } from "./app.js";
import { $, later, toast } from "./kit.js";
import { REGION, readerSays } from "./live.js";
import { closeStage, openStage } from "./stage.js";

/** The question was answered or closed: it does not come again by itself. */
const ASKED = "bmr-islands-asked";
/** The character picked, until it is linked: the page may change its server or wait for a sign-in first. */
const PICKED = "bmr-islands-me";

const form = { name: "", found: null, down: [], busy: false, msg: "" };
const clear = () => Object.assign(form, { name: "", found: null, down: [], busy: false, msg: "" });

const picked = () => {
  try {
    return JSON.parse(localStorage.getItem(PICKED));
  } catch {
    return null;
  }
};
const on = (region) => form.found?.find((p) => p.region === region);
const field = (className) =>
  `<input ${className ? `class="${className}"` : 'type="text"'} id="whoName" maxlength="20" autocomplete="off" spellcheck="false" aria-label="Name of your character" placeholder="Character name" value="${esc(form.name)}" data-input="whoType(this.value)" data-enter="whoFind()">`;

// ---- the short form in Battle trophies

function resultHTML() {
  const { found, down } = form;
  if (!found) return "";
  const playing = readerSays().server;
  const line = (p) => {
    const facts = [p.guild ? esc(p.guild) : "No guild", p.fame ? `${fmt(p.fame)} fame` : ""].filter(Boolean).join(", ");
    return `<button class="tg8" data-click="whoPick('${p.region}')"><span><b>${REGION[p.region]}</b><small>${esc(p.name)}: ${facts}${playing === p.region ? ", you play here right now" : ""}</small></span><span class="ms">chevron_right</span></button>`;
  };
  const missing = down.length ? `<div class="sub8 wrn">${down.map((r) => REGION[r]).join(" and ")} did not answer. Try again in a moment if you play there.</div>` : "";
  if (!found.length) return `<div class="sub8">${down.length ? "Not found on the other servers." : "No character with this name on any server. Check the spelling."}</div>${missing}`;
  const title = found.length > 1 ? `This name exists on ${found.length} servers. Which one is you?` : "Is this you?";
  return `<div><div class="sec"><span>${title}</span></div><div class="set8">${found.map(line).join("")}</div></div>${missing}`;
}
/** The field for the name, and what was found. */
export function finderHTML() {
  return `<div class="alr">${field("inp")}<button class="btn ${form.found?.length ? "" : "primary"}" data-click="whoFind()" ${form.busy ? "disabled" : ""}>${form.busy ? "Looking" : "Find"}</button></div>${form.msg ? `<div class="sub8 wrn" role="status">${esc(form.msg)}</div>` : ""}<div role="status">${resultHTML()}</div>`;
}
let onChange = () => {};
/** Calls back when the form has to be drawn again; with true once a character was linked. */
export function watchFinder(fn) {
  onChange = fn;
}
function redraw() {
  if (!ui.root) return;
  if (asking()) drawServers();
  onChange();
}

async function find() {
  const name = form.name.trim();
  if (!name || form.busy) return;
  Object.assign(form, { busy: true, msg: "", found: null, down: [] });
  redraw();
  try {
    const { found, down } = await api.findFighter(name);
    Object.assign(form, { found, down });
  } catch (error) {
    form.msg = error.message;
  }
  form.busy = false;
  redraw();
}

function pick(region) {
  const p = on(region);
  if (!p) return;
  localStorage.setItem(PICKED, JSON.stringify({ name: p.name, region, fresh: true }));
  clear();
  const go = () => {
    closeAsk();
    if (region === ui.region) return void applyWho(true);
    ui.pickRegion(region); // the page opens again for that server and goes on in applyWho()
  };
  if (!asking()) return go();
  $("#who9").innerHTML = `<div class="hi9" role="status"><h2>Hello, ${esc(p.name)}.</h2><p>${[p.guild && esc(p.guild), REGION[region]].filter(Boolean).join(", ")}</p></div>`;
  later(go, 1500);
}

/** Takes over the character that was picked: its name on the plan, and its trophies once signed in. */
export async function applyWho(byHand = false) {
  const p = picked();
  if (!p || p.region !== ui.region || ui.visit) return;
  const { name, region } = p;
  if (p.fresh) {
    const now = chOf(S.ch);
    if (/^Character \d+$/.test(now.n) || now.n === S.shareName) now.n = name;
    S.shareName = name;
    save();
    localStorage.setItem(PICKED, JSON.stringify({ name, region }));
    renderIns();
  }
  if (!signedIn()) {
    if (byHand) toast(`<a href="/login?next=/islands">Sign in</a> and your best kills hang on your island.`, 9000);
    return;
  }
  const { server, who } = readerSays();
  try {
    const here = trophies.fighter?.name === name || (await linkFighter(name, server === region ? who : ""));
    localStorage.removeItem(PICKED);
    if (!here || !ui.root) return;
    onChange(true);
    const { fighter, kills } = trophies;
    const n = kills.length;
    toast(n ? `<b>${n} ${n === 1 ? "trophy" : "trophies"} on your island.</b> New kills land there by themselves.` : fighter?.checked ? "<b>You are linked.</b> There are no kills in the last two months. The next one lands on your island by itself." : "<b>You are linked.</b> Albion's killboard is slow right now: your kills land on your island within about 10 to 30 minutes.", 9000);
  } catch (error) {
    if (error.status >= 400 && error.status < 500 && error.status !== 429) localStorage.removeItem(PICKED);
    if (ui.root && ui.region === region) toast(esc(error.message), 9000);
  }
}

// ---- the question over the whole page

/** What one server says about the name: nothing yet, looking, this is who plays there, or nobody. */
function serverHTML(region) {
  const p = on(region);
  const name = `<em>${REGION[region]}</em>`;
  if (p) return `<button class="sv9 hit" data-click="whoPick('${region}')">${name}<b>${p.guild ? esc(p.guild) : "No guild"}</b><small>${p.fame ? `${fmt(p.fame)} fame` : "No kills yet"}</small><span>${readerSays().server === region ? "You play here right now" : "This is me"}<span class="ms">arrow_forward</span></span></button>`;
  const text = form.busy ? "Looking" : form.down.includes(region) ? "Does not answer right now" : form.found ? "Nobody with this name" : "";
  return `<div class="sv9 ${form.busy ? "busy" : form.found ? "none" : ""}">${name}<small>${text}</small></div>`;
}
function drawServers() {
  const { found, busy, msg } = form;
  $("#whoSrv").innerHTML = ["eu", "us", "asia"].map(serverHTML).join("");
  $("#whoSrv").classList.toggle("show", busy || !!found);
  $("#whoSay").textContent = msg || (busy ? "" : !found ? "" : !found.length ? "Check the spelling and try again." : found.length > 1 ? "The name is taken on several servers. Which one is you?" : "Is this you?");
  $("#whoGo").disabled = busy;
}
function drawAsk(change) {
  const { fighter } = trophies;
  const me = fighter?.name || S.shareName;
  const text = change && me ? `Right now you are ${esc(me)} on ${REGION[ui.region]}.` : "Tell us your character, and this island becomes yours.";
  const why = [["trophy", "Your best kills on your island"], ["leaderboard", "Your name in the ranking"], ["flag", "Your regears from the guild"]];
  openStage("who9", "Your character").innerHTML = `<div class="ak9"><img class="lg" src="/apple-touch-icon.png" alt="">
    <h2>Who are you in Albion?</h2><p>${text}</p>
    <div class="nm9">${field("")}<button id="whoGo" data-click="whoFind()" aria-label="Find"><span class="ms">arrow_forward</span></button></div>
    <div class="say9" id="whoSay" role="status"></div>
    <div class="svs9" id="whoSrv"></div>
    ${change ? "" : `<ul class="wy9">${why.map(([icon, t]) => `<li><span class="ms">${icon}</span>${t}</li>`).join("")}</ul>`}
    <button class="skp9" data-click="whoSkip()">${change ? "Close" : "Not now"}</button>
    <small>${change ? "" : "You don't have to. "}We only look the name up on Albion's public killboard.</small></div>`;
  drawServers();
  $("#whoName").focus();
}
/** The site asks a new visitor for the server and a style first, each a moment after the page opened. */
const siteAsks = () => [...document.querySelectorAll('[aria-modal="true"]')].some((el) => !ui.root.contains(el));
/** Asks once, on the first visit, whoever has not said it yet. */
export function askWho() {
  later(ask, 700);
}
function ask() {
  if (!ui.root || ui.visit || $("#which8") || $("#con9") || localStorage.getItem(ASKED) || S.shareName || trophies.fighter || picked()) return;
  if (siteAsks()) return void later(ask, 500);
  drawAsk(false);
}
/** The name as the settings show it. */
export const myName = () => trophies.fighter?.name || S.shareName || "";
export const asking = () => !!$("#who9");
let onClose = () => {};
/** Calls back once the question is gone. */
export function afterAsk(fn) {
  onClose = fn;
}
export function closeAsk() {
  if (!asking()) return;
  localStorage.setItem(ASKED, "1");
  clear();
  closeStage("who9");
  onClose();
  onClose = () => {};
}

export const resetWho = clear;

register({
  whoType(name) {
    form.name = name;
  },
  whoFind: () => void find(),
  whoPick: pick,
  whoSkip: closeAsk,
  changeWho() {
    clear();
    drawAsk(true);
  }
});
