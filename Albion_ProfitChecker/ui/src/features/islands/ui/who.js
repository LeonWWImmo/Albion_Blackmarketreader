// Who the player is in game: the character's name and the server it is on. The same name can belong to
// a different player on every server, so the killboards of all of them are asked and the player picks
// the one with their guild. Asked once on the first visit (never a must), and in Battle trophies.
import { api, signedIn } from "../core/api.js";
import { esc, fmt } from "../core/format.js";
import { S, chOf, save, ui } from "../core/state.js";
import { linkFighter, trophies } from "../core/trophies.js";
import { register } from "./actions.js";
import { renderIns } from "./app.js";
import { $, layer, toast } from "./kit.js";
import { REGION, readerSays } from "./live.js";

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

// ---- the form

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
  return `<div class="alr"><input class="inp" id="whoName" maxlength="20" autocomplete="off" spellcheck="false" aria-label="Name of your character" placeholder="Character name" value="${esc(form.name)}" data-input="whoType(this.value)" data-enter="whoFind()"><button class="btn ${form.found?.length ? "" : "primary"}" data-click="whoFind()" ${form.busy ? "disabled" : ""}>${form.busy ? "Looking" : "Find"}</button></div>${form.msg ? `<div class="sub8 wrn" role="status">${esc(form.msg)}</div>` : ""}<div role="status">${resultHTML()}</div>`;
}
let onChange = () => {};
/** Calls back when the form has to be drawn again; with true once a character was linked. */
export function watchFinder(fn) {
  onChange = fn;
}
function redraw() {
  if (!ui.root) return;
  if ($("#who9")) drawAsk();
  onChange();
}

async function find() {
  const name = form.name.trim();
  if (!name || form.busy) return;
  Object.assign(form, { busy: true, msg: "", found: null });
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
  const p = form.found?.find((x) => x.region === region);
  if (!p) return;
  localStorage.setItem(PICKED, JSON.stringify({ name: p.name, region }));
  clear();
  closeAsk();
  if (region === ui.region) return void applyWho(true);
  toast(`Switching to ${REGION[region]}`);
  ui.pickRegion(region); // the page opens again for that server and goes on in applyWho()
}

/** Takes over the character that was picked: its name on the plan, and its trophies once signed in. */
export async function applyWho(byHand = false) {
  const p = picked();
  if (!p || p.region !== ui.region || ui.visit) return;
  const { name, region } = p;
  if (!S.shareName || S.shareName === trophies.fighter?.name) S.shareName = name;
  const now = chOf(S.ch);
  if (/^Character \d+$/.test(now.n)) now.n = name;
  save();
  renderIns();
  if (!signedIn()) {
    if (byHand) toast(`<b>Hello ${esc(name)}.</b> <a href="/login?next=/islands">Sign in</a> and your best kills hang on your island.`, 9000);
    return;
  }
  const { server, who } = readerSays();
  try {
    if (trophies.fighter?.name !== name) await linkFighter(name, server === region ? who : "");
    localStorage.removeItem(PICKED);
    if (!ui.root) return;
    onChange(true);
    toast(`<b>Hello ${esc(name)}.</b> Your best kills are on their way to your island.`, 6000);
  } catch (error) {
    if (error.status >= 400 && error.status < 500 && error.status !== 429) localStorage.removeItem(PICKED);
    if (ui.root) toast(esc(error.message), 9000);
  }
}

// ---- the question on the first visit

function drawAsk() {
  layer("who9", "").innerHTML = `<div class="card8" role="dialog" aria-modal="true" aria-labelledby="who9T"><b id="who9T">What is your name in game?</b><p>You don't have to say. With it your island can do more:</p>
    <ul class="wy9"><li><span class="ms">trophy</span>Your best kills hang on your island as trophies</li><li><span class="ms">leaderboard</span>You show up with your name in the ranking</li><li><span class="ms">flag</span>Your guild knows which regear is yours</li></ul>
    <div class="fd9">${finderHTML()}</div>
    <div class="sub8">We only look it up on Albion's public killboard. You can change it at any time under Battle trophies.</div>
    <div class="wb9"><button class="btn" data-click="whoSkip()">Not now</button></div></div>`;
}
/** Asks once, on the first visit, whoever has not said it yet. */
export function askWho() {
  if (!ui.root || ui.visit || $("#which8") || localStorage.getItem(ASKED) || S.shareName || trophies.fighter || picked()) return;
  drawAsk();
  $("#whoName").focus();
}
export const asking = () => !!$("#who9");
let onClose = () => {};
/** Calls back once the question is gone. */
export function afterAsk(fn) {
  onClose = fn;
}
export function closeAsk() {
  if (!asking()) return;
  localStorage.setItem(ASKED, "1");
  $("#who9").remove();
  onClose();
}

export const resetWho = clear;

register({
  whoType(name) {
    form.name = name;
  },
  whoFind: () => void find(),
  whoPick: pick,
  whoSkip: closeAsk
});
