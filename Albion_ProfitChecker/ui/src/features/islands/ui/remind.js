// Reminders: the drawer behind the bell with the timers of every island and with the messages to this
// device and to the player's own channel on our Discord. The server sends them (api/_lib/reminders.js) from the list that sendDue() keeps up
// to date there; without an account this page sends them itself while it is open.
import { api, signedIn } from "../core/api.js";
import { allowed, deviceCheck, deviceMode, deviceOff, deviceOn, showNote } from "../core/device.js";
import { dueList, islandTimers, rounds } from "../core/due.js";
import { dur, esc, fmt, icon, nm } from "../core/format.js";
import { buyP, sellP } from "../core/market.js";
import { S, save, ui } from "../core/state.js";
import { syncedUser } from "../core/sync.js";
import { q, register } from "./actions.js";
import { alarmOff, alarmSync, ring } from "./alarm.js";
import { renderIns } from "./app.js";
import { openItem } from "./details.js";
import { $, blk, copyTxt, inf, later, more, openDr, secI, swRow, toast } from "./kit.js";
import { channelOf } from "./guildChannel.js";
import { liveStrip } from "./live.js";

const SEND_AFTER_MS = 6000;
/** How often the drawer looks whether the channel is there, and for how long. */
const LOOK_MS = 5000;
/** After the first minutes, or with the drawer closed, it looks less often. */
const LOOK_SLOW_MS = 20_000;
const LOOK_FAST_FOR_MS = 5 * 60_000;
/** The server sends every 5 minutes and tries again for an hour: what is ready since then may still wait there. */
const UNSENT_MS = 3600_000;
/** A list that could not be saved is sent again after this long, then after twice as long and so on. */
const RETRY_MS = 10_000;
const RETRY_MAX_MS = 5 * 60_000;
/** How often the times in the open drawer move on. */
const CLOCK_MS = 20_000;

const DEFAULTS = { ready: true, alerts: true, discord: true, again: true, sound: true, quiet: true, from: 23, to: 8 };
/** `on`: the server sends this player's reminders somewhere (any device, or Discord); kept with the plan. */
const remind = () => (S.remind = { ...DEFAULTS, ...S.remind });
const quietHours = (r) => (r.quiet ? r : null);
const messages = (r, past) => dueList(quietHours(r), r.again, past);
const mode = () => deviceMode(syncedUser());
export const remindOn = () => !!mode() || (signedIn() && !!S.remind?.on);

/** What the server says is connected; null before it was asked. */
let info = null;
let failed = "";
/** The one-time code for Discord: { code, until }. */
let code = null;
let busy = false;
/** What the drawer shows: "timers" or "messages". */
let tab = "timers";

// ---- the timers of every island

const many = (n, one) => `${n} ${one}${n === 1 ? "" : "s"}`;
/** One line: what it is, how long it still takes, and its button. */
function timerLine({ ch, city }, g, now) {
  const left = g.at - now;
  const state = !g.at ? "No timer" : left <= 0 ? "Ready to harvest" : `Ready in ${dur(left)}`;
  const bar = left > 0 ? `<i class="tb8"><em style="width:${Math.max(2, Math.min(100, (1 - left / (g.h * 3600e3)) * 100))}%"></em></i>` : "";
  const go = `data-click="startSpots(${+ch},${q(city)},'${g.keys.join()}')"`;
  const button = !g.at ? `<button class="btn" ${go}>Start</button>` : left <= 0 ? `<button class="btn primary" ${go}>Harvested</button>` : `<button class="tl8" ${go} title="Planted again: start from now">Restart</button>`;
  return `<div class="ln tm9 ${g.at && left <= 0 ? "go" : ""}"><img src="${icon(g.img, 64)}" alt=""><span class="tx"><b>${g.name}${g.keys.length > 1 ? ` <i>×${g.keys.length}</i>` : ""}</b><small>${state}</small>${bar}</span>${button}</div>`;
}
function islandBlock(island, now) {
  const { ready, running, idle } = rounds(island.spots, now);
  const keys = (list) => list.flatMap((g) => g.keys).join();
  const all = (label, list) => (list.length > 1 ? `<button class="tl8" data-click="startSpots(${+island.ch},${q(island.city)},'${keys(list)}')">${label}</button>` : "");
  return `<div>${secI(esc(island.who ? `${island.city}, ${island.who}` : island.city), "", all("All harvested", ready) || all("Start all", idle))}<div class="lst">${[...ready, ...running, ...idle].map((g) => timerLine(island, g, now)).join("")}</div></div>`;
}
/** Ready islands first, then by what comes next, the ones without a timer last. */
const urgency = ({ spots }) => Math.min(...spots.map((x) => x.at ?? Infinity));
function timersHTML() {
  if (ui.visit) return '<div class="sub8">Go back to your own island to see its timers.</div>';
  const now = Date.now();
  const list = islandTimers().sort((a, b) => urgency(a) - urgency(b) || 0);
  const live = liveStrip();
  const connect = live ? "" : `<div class="rl9"><button class="tg8" data-click="openReader()"><span><b>Fill in the times by themselves</b><small>Connect the game and leave our program running</small></span><span class="ms">chevron_right</span></button></div>`;
  const off = remindOn() ? "" : `<div class="rl9"><button class="tg8" data-click="remindTab('messages')"><span><b>Messages are off</b><small>Get told when something is ready, also on Discord</small></span><span class="ms">chevron_right</span></button></div>`;
  if (!list.length) return `<div class="emp"><b>Nothing is planted yet</b><p>Put fields, animals or laborers on your island first. Their timers show up here.</p></div>${live || connect}`;
  const spots = list.flatMap((x) => x.spots);
  const ready = spots.filter((x) => x.at && x.at <= now).length;
  const next = Math.min(...spots.map((x) => (x.at > now ? x.at : Infinity)));
  const head = ready ? `${ready} ready to harvest` : next < Infinity ? `Next in ${dur(next - now)}` : "No timer is running";
  const sub = ready || next < Infinity ? `${many(spots.filter((x) => x.at > now).length, "timer")} running` : "Click Start after planting in game.";
  return `${live}<div class="big8 tb9"><b>${head}</b><span>${sub}</span></div>${list.map((x) => islandBlock(x, now)).join("")}<div class="set8">${connect}${off}</div>`;
}
let clock = 0;
/** The times move on while the drawer is open. */
function tick() {
  clearTimeout(clock);
  clock = later(() => {
    if (shown() && tab === "timers" && !document.hidden) redrawRemind();
    if (shown()) tick();
  }, CLOCK_MS);
}

// ---- the messages

const HELP = [
  ["When do I get a message?", "When crops, animals or laborers are ready. What you plant within 15 minutes comes as one message."],
  ["What do I have to do?", "Click “Start” after planting and “Harvested” after each round, here or on your island. With the game connected it happens by itself."],
  ["What if I miss it?", "The message stays on screen until you click it. If nothing was harvested you are told again after 30 minutes, 1 hour and 2 hours."],
  ["Which islands?", "All cities and characters of the server you play on."],
  ["Who sees my Discord channel?", "You, the friends you invite and our server team. Type /invite there to let a friend in, /uninvite to take them out."]
];

function deviceRow() {
  const perm = allowed();
  const now = mode();
  if (perm === "none") return note("This device", "This browser can't show messages. On an iPhone, use Discord.");
  if (perm === "denied") return note("This device", "Blocked by your browser. Allow messages for this site in its settings.");
  const sub = { push: "Also when the page is closed", tab: "Only while this page is open", "": signedIn() ? "A message from your browser" : "While this page is open" }[now];
  const tip = signedIn() ? "Turn it on once on every PC or phone you want a message on." : "Sign in and messages also come when the page is closed.";
  return line(swRow(now, "This device", sub, "remindDevice()"), tip);
}
function discordRow(r) {
  if (!signedIn()) return note("Discord", '<a href="/login?next=/islands">Sign in</a> to get pinged in your own private channel.');
  if (!info) return note("Discord", failed ? esc(failed) : "Looking…");
  if (info.channel) return line(swRow(r.discord, "Discord", esc(`#${info.channel.name}`), `setRemind('discord',${!r.discord})`), "A ping in your own private channel. Price alerts from the Price Checker arrive there too, unless you use your own webhook.");
  if (!info.discord) return note("Discord", info.soon ? "Your own private channel. Coming soon." : import.meta.env.DEV ? "Only on the live site: Discord can't reach this computer." : "Not available right now.");
  return line('<button class="tg8" data-click="remindCode()"><span><b>Discord</b><small>A ping in your own private channel</small></span><span class="ms">chevron_right</span></button>', "We make a channel on our Discord that only you, the friends you invite and our server team see.");
}
/** The guild's channel is made and joined on the guild island. */
function guildRow() {
  if (!signedIn() || !info) return "";
  const channel = channelOf();
  if (!channel && !info.discord) return "";
  return line(`<button class="tg8" data-click="openGuild()"><span><b>Guild channel</b><small>${channel ? esc(`#${channel.name}`) : "One for your whole guild"}</small></span><span class="ms">chevron_right</span></button>`, "The leader makes it on the guild island, everybody else gets in with a code. Regears are posted there.");
}
const line = (row, tip) => `<div class="rl9">${row}${inf(tip)}</div>`;
const note = (title, text) => `<div class="rl9"><div class="tg8"><span><b>${title}</b><small>${text}</small></span></div></div>`;

const steps = () => `<ol class="dc9">
  <li><span><b>Join our Discord</b><small>Skip this if you are in already</small></span><a class="btn" href="${esc(info.invite)}" target="_blank" rel="noopener">Join</a></li>
  <li><span><b>Copy your code</b><small>Works once, for 15 minutes</small></span><button class="btn cd9" data-click="copyCode(this)">${esc(code.code)}</button></li>
  <li><span><b>Create your channel</b><small>Click the button there and paste the code</small></span><a class="btn" href="${esc(info.lobby)}" target="_blank" rel="noopener">Open</a></li>
</ol><div class="sub8" role="status">${Date.now() < code.until ? "Waiting for your channel. This page notices it by itself." : '<button class="tl8" data-click="remindCode()">The code ran out. Get a new one</button>'}</div>`;

const hours = (key, value) =>
  `<select data-change="setQuiet('${key}',this.value)" aria-label="Quiet ${key}">${Array.from({ length: 24 }, (_, h) => `<option value="${h}"${h === value ? " selected" : ""}>${String(h).padStart(2, "0")}:00</option>`).join("")}</select>`;

function nextUp(r) {
  const [next] = r.ready ? messages(r) : [];
  if (!r.ready) return "";
  if (!next) return '<div class="nx"><div><b>No timer is running</b><small>Click “Start” under Timers after planting.</small></div></div>';
  return `<div class="nx"><div><b>Next message in ${dur(next.at - Date.now())}</b><small>${esc([next.city, next.who].filter(Boolean).join(", "))}: ${esc(next.what.join(", "))}${next.held ? ", after your quiet hours" : ""}</small></div></div>`;
}

const tabs = () => `<div class="seg fill">${[["timers", "Timers"], ["messages", "Messages"]].map(([k, l]) => `<button class="${tab === k ? "on" : ""}" data-click="remindTab('${k}')">${l}</button>`).join("")}</div>`;
function drawRemind() {
  openDr(`<span class="rmdr"></span><div class="dr-h"><div><div class="t">Reminders</div><div class="s">Know when your islands need you.</div></div><button class="x" data-click="closeDr()" title="Close"><span class="ms">close</span></button></div>${tabs()}${tab === "timers" ? timersHTML() : messagesHTML()}`);
}
function messagesHTML() {
  const r = remind();
  const count = S.alerts?.length || 0;
  const waiting = signedIn() && info && !info.channel && code;
  return `${nextUp(r)}
    <div class="rm9">${secI("Where")}<div class="set8">${deviceRow()}${discordRow(r)}${guildRow()}</div>${waiting ? steps() : ""}
      ${remindOn() ? `<div class="rb9"><button class="btn" data-click="testNote()">Send a test</button>${info?.channel ? `<a class="btn" href="${esc(info.channel.url)}" target="_blank" rel="noopener">Open my channel</a>` : ""}</div>` : ""}</div>
    <div class="rm9">${secI("What")}<div class="set8">
      ${line(swRow(r.ready, "Something is ready", "Crops, animals and laborers", `setRemind('ready',${!r.ready})`), "Follows the timers of your islands, in every city.")}
      ${line(swRow(r.again, "Tell me again", "Until I have harvested", `setRemind('again',${!r.again})`), "After 30 minutes, 1 hour and 2 hours. It stops as soon as you click Harvested, or our program saw it in game.")}
      ${line(swRow(r.sound, "Sound on this page", "A chime when something is ready", `setRemind('sound',${!r.sound})`), "Only while Islands is open in a tab.")}
      ${line(swRow(r.alerts, "Price alerts", count ? `${count} set` : "Set one on any item in the Market tab", `setRemind('alerts',${!r.alerts})`), "These need this page open. For alerts with the page closed, set them in the Price Checker (Premium).")}
      ${line(swRow(r.quiet, "Quiet hours", r.quiet ? "Messages wait until they end" : "Off", `setRemind('quiet',${!r.quiet})`), "What gets ready in these hours is told when they are over.")}
      ${r.quiet ? `<div class="qh9">${hours("from", r.from)}<span>to</span>${hours("to", r.to)}</div>` : ""}</div>
      ${count ? `<div class="alist">${S.alerts.map(alertRow).join("")}</div>` : ""}</div>
    ${more("How it works", `<dl class="hw9">${HELP.map(([q, a]) => `<dt>${q}</dt><dd>${a}</dd>`).join("")}</dl>${info?.channel ? '<button class="tl8 rm" data-click="remindLeave()">Delete my Discord channel</button>' : ""}`)}`;
}
const shown = () => !!$("#drawer.show .rmdr");
/** Draws the open drawer again where the player was. */
function redrawRemind() {
  if (!shown()) return;
  const at = $("#drawer").scrollTop;
  drawRemind();
  $("#drawer").scrollTop = at;
}

export function openRemind() {
  drawRemind();
  tick();
  void look();
}
/** Asks the server what is connected. */
async function look() {
  if (!signedIn()) return;
  const who = syncedUser();
  try {
    const now = await api.reminders();
    if (!ui.root || who !== syncedUser()) return;
    info = now;
    failed = "";
    if (info.channel) code = null;
    const on = !!info.channel || info.devices > 0;
    if (who && on !== !!S.remind?.on) {
      remind().on = on;
      changed();
    } else redrawRemind();
  } catch (error) {
    failed = error.message;
    redrawRemind();
  }
}
let looking = 0;
/** While the player is on Discord with the code: is the channel there yet? */
function lookOn() {
  const mine = ++looking;
  const from = Date.now();
  const again = () =>
    later(
      async () => {
        if (mine !== looking || !code) return;
        if (document.hidden) return again();
        const last = Date.now() > code.until;
        await look();
        if (mine !== looking) return;
        if (info?.channel) return toast(`<b>Connected.</b> Your pings go to #${esc(info.channel.name)}.`, 6000);
        if (!last || failed || !code) return again();
        code.over = true; // no channel came of it
        scheduleNotes();
      },
      shown() && Date.now() - from < LOOK_FAST_FOR_MS ? LOOK_MS : LOOK_SLOW_MS
    );
  again();
}
/** With a code the channel can be there any moment, also when this page is closed by then: the server gets the list before. */
const codeOpen = () => !!code && !code.over;

function changed() {
  save();
  scheduleNotes();
  renderIns();
  renderBell();
  redrawRemind();
}
/** One click at a time; says what went wrong. */
async function act(work) {
  if (busy) return;
  busy = true;
  try {
    await work();
  } catch (error) {
    if (ui.root) toast(esc(error.message || "That did not work. Try again in a moment."), 6000);
  } finally {
    busy = false;
  }
}

export function renderBell() {
  const on = remindOn();
  const bell = $("#bellBtn");
  bell.classList.toggle("todo", !on);
  bell.title = on ? "Reminders are on" : "Reminders are off";
}

// ---- sending

function send(title, body, img, tag) {
  void showNote(title, body, icon(img, 128), tag).then((ok) => ok || (ui.root && toast(`<b>${esc(title)}</b> ${esc(body)}`, 6000)));
}

/** The longest a browser's timer can wait, about 24 days. */
const WAIT_MAX_MS = 2 ** 31 - 1;
let planning = 0;
let waiting = [];
let sending = 0;
let sent = "";
let misses = 0;
/** Names this page and counts its lists: an older one that arrives late does not replace a newer one. */
const PAGE = Math.random().toString(36).slice(2, 12) || "0";
let lists = 0;
/** Another number for every player and server the page is open for. */
let round = 0;
/** Brings the messages in line with the plan; called after every change. */
export function scheduleNotes() {
  clearTimeout(planning);
  planning = later(plan, 500);
  if (tab === "timers") redrawRemind();
  alarmSync();
}
function plan() {
  waiting.forEach(clearTimeout);
  waiting = [];
  if (ui.visit || !ui.root) return;
  const r = { ...DEFAULTS, ...S.remind };
  const here = mode();
  if (here && r.alerts) tellAlerts();
  // the server sends the message to a browser with push; the card on the page comes either way
  if (r.ready && remindOn())
    for (const e of messages(r)) {
      const wait = e.at - Date.now();
      if (wait >= WAIT_MAX_MS) continue;
      const tell = () => {
        ring(r.sound);
        if (here === "tab") send(e.again ? `Still waiting: ${e.city}` : `${e.city} island is ready`, (e.who ? `${e.who}: ` : "") + e.what.join(", "), e.img, `islands-${e.city}`);
      };
      waiting.push(later(tell, wait));
    }
  clearTimeout(sending);
  sending = syncedUser() && S.remind ? later(() => void sendDue(), SEND_AFTER_MS) : 0;
}
/** Gives the server the list of what gets ready, when it is another one than last time. */
export async function sendDue() {
  clearTimeout(sending);
  sending = 0;
  if (ui.visit || !syncedUser() || !S.remind) return;
  const r = remind();
  const on = r.on || codeOpen();
  if (!on && !sent) return;
  const list = { region: ui.region, discord: r.discord, due: on && r.ready ? messages(r, UNSENT_MS).map(({ at, city, who, what, img, again }) => ({ at, city, who, what, img, again })) : [] };
  const text = JSON.stringify(list);
  if (text === sent) return;
  const before = sent;
  const mine = round;
  sent = text;
  try {
    await api.remind("save", { ...list, made: `${PAGE}:${++lists}` });
    if (mine === round) misses = 0;
  } catch (error) {
    console.warn("Islands: reminders not saved", error);
    if (mine !== round || sent !== text) return; // another player or server by now, or a newer list is on its way
    sent = before;
    const passing = !error.status || error.status === 429 || error.status >= 500;
    if (passing && !sending) sending = later(() => void sendDue(), Math.min(RETRY_MAX_MS, RETRY_MS * 2 ** misses++));
  }
}
/** The page closes: what was not sent yet goes now. */
export function flushRemind() {
  if (sending) void sendDue();
}

/** Another account, another server, or the page closes: nothing of the old one stays. */
export function resetRemind() {
  waiting.forEach(clearTimeout);
  clearTimeout(planning);
  clearTimeout(sending);
  waiting = [];
  planning = sending = misses = 0;
  round++;
  sent = failed = "";
  info = code = null;
  looking++;
  alarmOff();
}
/** The player is known and their plan is in place. */
export function startRemind() {
  const user = syncedUser();
  if (user) {
    void deviceCheck(user).catch(() => {});
    void look(); // a channel or device connected elsewhere counts here too
  }
  renderBell();
  scheduleNotes();
  redrawRemind();
}

// ---- price alerts, checked with every new price list

function alertState(a) {
  const now = a.side === "above" ? sellP(a.id).p : buyP(a.id).p;
  return { now, hit: now != null && (a.side === "above" ? now >= a.price : now <= a.price) };
}
/** Tells about alerts whose price is there, once until it is gone again. */
function tellAlerts() {
  for (const a of S.alerts ?? []) {
    const { now, hit } = alertState(a);
    if (now == null) continue; // no price (yet): nothing to say about it
    if (hit && !a.told) send(nm(a.id), a.side === "above" ? `Sells for ${fmt(now)} now` : `Costs ${fmt(now)} now`, a.id);
    a.told = hit;
  }
}

let side = "above";
export function alertBlk(id) {
  const mine = (S.alerts ?? []).flatMap((a, i) => (a.id === id ? [alertRow(a, i)] : []));
  const sell = sellP(id).p;
  const buy = buyP(id).p;
  const start = Math.round(side === "above" ? (sell || 0) * 1.1 : (buy || 0) * 0.9);
  return `<div id="alertBlk">${blk(
    "Price alert",
    `<div class="alf"><div class="seg fill"><button class="${side === "above" ? "on" : ""}" data-click="alertSide('${id}','above')">Sell price above</button><button class="${side === "below" ? "on" : ""}" data-click="alertSide('${id}','below')">Buy price below</button></div>
    <div class="alr"><input type="number" id="alP" min="1" aria-label="Price" value="${start || ""}"><button class="btn primary" data-click="addAlert('${id}')">Set alert</button></div>
    <div class="sub8">Now: sell ${fmt(sell)}, buy ${fmt(buy)}</div></div>${mine.length ? `<div class="alist">${mine.join("")}</div>` : ""}`
  )}</div>`;
}
function alertRow(a, i) {
  const { now, hit } = alertState(a);
  return `<div class="al-r"><img src="${icon(a.id, 48)}" alt=""><button class="tx" data-click="openItem('${a.id}')"><b>${nm(a.id)}</b><small>${a.side === "above" ? "sell above" : "buy below"} ${fmt(a.price)}, now ${fmt(now)}</small></button><em class="${hit ? "hit" : ""}">${hit ? "Now!" : "waiting"}</em><button class="ib" data-click="delAlert(${i})" title="Remove"><span class="ms">close</span></button></div>`;
}
function showAlert(id) {
  openItem(id);
  $("#alertBlk").scrollIntoView({ block: "center" });
}

register({
  openRemind,
  remindTab(k) {
    tab = k;
    drawRemind();
  },
  remindDevice: () =>
    void act(async () => {
      const user = syncedUser();
      if (mode()) {
        await deviceOff();
        info = info && { ...info, devices: Math.max(0, info.devices - 1) };
      } else {
        if (user && !info) info = await api.reminders().catch(() => null);
        const now = await deviceOn(user, info?.pushKey);
        if (!now) toast("Your browser did not allow messages.");
        if (now === "push" && info) info = { ...info, devices: info.devices + 1 };
      }
      if (!ui.root) return;
      if (user && info) remind().on = !!info.channel || info.devices > 0;
      changed();
    }),
  remindCode: () =>
    void act(async () => {
      if (code && Date.now() < code.until) return;
      code = await api.remind("code", {});
      if (!ui.root) return;
      redrawRemind();
      remind(); // from now on the server gets the list
      scheduleNotes();
      lookOn();
    }),
  copyCode: (btn) => void copyTxt(code.code, btn),
  remindLeave: () => {
    if (!confirm("Delete your Discord channel with everything in it?")) return;
    void act(async () => {
      await api.remind("leave", {});
      await look();
    });
  },
  testNote: () =>
    void act(async () => {
      ring(remind().sound, true);
      if (mode() === "tab") send("Lymhurst island is ready", "9x Carrots, 3x Chicken pasture\nA test. A real one looks just like this.", "T1_CARROT");
      if (signedIn() && S.remind?.on) await api.remind("test", {});
      toast("Test sent.");
    }),
  setRemind(k, on) {
    remind()[k] = on;
    changed();
  },
  setQuiet(k, h) {
    remind()[k] = +h;
    changed();
  },
  alertSide(id, v) {
    side = v;
    showAlert(id);
  },
  addAlert(id) {
    const price = Math.round(+$("#alP").value || 0);
    if (price <= 0) return;
    const a = { id, side, price };
    a.told = alertState(a).hit;
    (S.alerts ??= []).push(a);
    save();
    showAlert(id);
  },
  delAlert(i) {
    const [a] = S.alerts.splice(i, 1);
    save();
    if (shown()) redrawRemind();
    else showAlert(a.id);
  }
});
