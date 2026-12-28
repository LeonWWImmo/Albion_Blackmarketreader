// The island fills itself while the player plays: the connection to the Island Reader on this PC (a
// WebSocket on 127.0.0.1), what the page says about it, and the drawer that explains it.
import { api } from "../core/api.js";
import { esc } from "../core/format.js";
import { apply, characterFor, dropUnseen, forget, needsItems, progress, seen, setItems, take } from "../core/reader.js";
import { S, save, setCh, ui } from "../core/state.js";
import { register } from "./actions.js";
import { redraw, renderIns, switchCity } from "./app.js";
import { fillChestPrices } from "./chests.js";
import { $, closeDr, later, openDr, secI, toast } from "./kit.js";

const ADDRESS = "ws://127.0.0.1:47655/";
/** Set once the reader was connected: from then on the page looks for it by itself. */
const ON = "bmr-islands-reader";
const DOWNLOAD = "/download/island-reader.exe";
const SOURCE = "https://github.com/LeonWWImmo/Albion_Blackmarketreader/tree/main/island-reader";
const RULES = "https://forum.albiononline.com/index.php/Thread/51604-Is-it-allowed-to-scan-your-internet-trafic-and-pick-up-logs/?postID=512670#post512670";
export const REGION = { eu: "Europe", us: "America", asia: "Asia" };

/** "off", "trying" (first click), "looking" (by itself, every few seconds) or "on". */
let state = "off";
let socket = null;
let wait = 0;
/** An island the player just came to: the page goes there too, once. */
let arrived = false;
let due = false;

const inWindows = () => /Windows/.test(navigator.userAgent);
const remembered = () => localStorage.getItem(ON) === "1";
const wrongServer = () => state === "on" && seen.server && seen.server !== ui.region;

/** For other parts of the page: is the reader there, the server the player is on, and the code of the character on its own island. */
export const readerSays = () => ({ on: state === "on", server: state === "on" ? seen.server : null, who: (state === "on" && seen.place?.who) || "" });
let onChange = () => {};
/** Calls back when that may have changed. */
export function onReader(fn) {
  onChange = fn;
}

function dial(first) {
  hangUp();
  state = first ? "trying" : "looking";
  const ws = (socket = new WebSocket(ADDRESS));
  ws.onopen = () => {
    if (ws !== socket) return;
    state = "on";
    wait = 0;
    localStorage.setItem(ON, "1");
    show();
  };
  ws.onmessage = (e) => {
    if (ws !== socket) return;
    let fact;
    try {
      fact = JSON.parse(e.data);
    } catch {
      return;
    }
    take(fact);
    if (fact.e === "island") arrived = !!seen.place?.city;
    if (!due) {
      due = true;
      later(work, 250); // the game sends a building and its plants in one go
    }
  };
  ws.onclose = () => {
    if (ws !== socket) return;
    socket = null;
    const was = state;
    state = remembered() ? "looking" : "off";
    if (was === "on") forget();
    if (was === "trying" && $("#drawer.show #live9")) toast("<b>The Island Reader does not answer.</b> Start it on this PC, then click Connect again.", 7000);
    show();
    if (remembered()) again();
  };
  show();
}
function again() {
  wait = Math.min(wait + 5000, 30000);
  later(() => {
    if (!socket && ui.root && remembered()) document.hidden ? again() : dial(false);
  }, wait);
}
function hangUp() {
  const old = socket;
  socket = null;
  old?.close();
}

/** Brings the plan in line with what came in. */
async function work() {
  due = false;
  if (!ui.root) return;
  if (seen.place?.city && !wrongServer()) {
    if (ui.visit || ui.busy) {
      due = true;
      return void later(work, 1500); // the plan waits while another island is on screen
    }
    if (needsItems()) {
      try {
        setItems((await api.items()).list);
      } catch {
        due = true;
        return void later(work, 20000);
      }
      if (!ui.root || ui.visit) return void work();
    }
    if (arrived) goThere();
    if (apply()) {
      save();
      redraw();
      if (seen.chests.size) void fillChestPrices();
    }
  }
  show();
}
function goThere() {
  arrived = false;
  const { city, who } = seen.place;
  const id = characterFor(who);
  if (id === S.ch && city === S.city && !S.sea) return;
  setCh(id);
  switchCity(city);
}

// ---- what the page says about it

function status() {
  if (state === "trying") return ["", "Looking for the Island Reader", "It asks once whether this page may read along. Your browser may ask too."];
  if (state !== "on") return ["", "Not connected", ""];
  if (wrongServer()) return ["warn", `You play on ${REGION[seen.server] ?? "another server"}`, `Pick ${REGION[seen.server] ?? "it"} as region at the top of this page.`];
  if (seen.changed) return ["warn", "Albion was updated", "The messages of the game changed. Quit the Island Reader and download it again. If that does not help, a new one is on its way."];
  if (!seen.server) return ["", "Waiting for Albion", "Start the game, or change the zone once."];
  if (!seen.place) return ["on", "Albion found", "Go to your island. Already there? Leave it once and come back."];
  if (seen.place.guild) return ["", "On a guild island", "Only your own islands are read for now."];
  if (seen.place.other) return ["", "On somebody else's island", "Nothing is read here."];
  return ["on", `Reading your ${seen.place.city} island`, "Walk around: the game only shows what is near you."];
}

/** The line in the panel while the reader is connected. */
export function liveStrip() {
  if (state !== "on") return "";
  const [tone, title, text] = status();
  return `<button class="nx lv9 ${tone}" data-click="openReader()"><i></i><div><b>${title}</b><small>${tone === "on" && seen.place?.city ? counts() : text}</small></div></button>`;
}
const many = (n, one) => `${n} ${one}${n === 1 ? "" : "s"}`;
function counts() {
  const p = progress();
  return [`${p.houses} of ${many(p.housesAll, "house")}`, many(p.farms, "farm"), many(p.opened, "chest")].join(", ");
}

function show() {
  const btn = $("#liveBtn");
  if (!btn) return;
  const [tone, title] = status();
  btn.className = `lb9 ${state === "on" ? tone || "wait" : ""}`;
  btn.title = title;
  btn.lastElementChild.textContent = state === "on" ? "Live" : "Connect game";
  if (S.tab === "island" && state === "on" && !S.sel && !S.cv) renderIns();
  if ($("#drawer.show #live9")) $("#live9").innerHTML = body();
  onChange();
}

const step = (n, title, text, button = "") => `<li><i>${n}</i><div><b>${title}</b><span>${text}</span>${button}</div></li>`;
function setup() {
  if (!inWindows()) return '<div class="sub8">This works on the Windows PC you play Albion on. Open this page there.</div>';
  return `<ol class="st9">
    ${step(1, "Get the Island Reader", "A small program for Windows 10 and 11, 46 KB, nothing to install.", `<a class="btn" href="${DOWNLOAD}" download>Download</a>`)}
    ${step(2, "Start it", "Windows asks for administrator rights: without them no program may listen to the network. It also warns about an unknown publisher (More info, Run anyway).")}
    ${step(3, "Connect", "The Island Reader asks whether this page may read along. Say yes, then go to your island in game.", `<button class="btn primary" data-click="connectReader()" ${state === "trying" ? "disabled" : ""}>${state === "trying" ? "Looking for it" : "Connect"}</button>`)}
  </ol>`;
}
function live() {
  const [tone, title, text] = status();
  const head = `<div class="nx lv9 ${tone}"><i></i><div><b>${title}</b><small>${text}</small></div></div>`;
  if (seen.changed) return `${head}<a class="btn" href="${DOWNLOAD}" download>Download</a>`;
  if (!seen.place?.city || wrongServer()) return head;
  const p = progress();
  const rows = [
    ["Houses", `${p.houses} of ${p.housesAll}`],
    ["Farms and pastures", p.farms],
    ["Plants and animals", p.growing],
    ["Laborers", p.laborers],
    ["Chests opened", p.boxes ? `${p.opened} (${p.boxes} seen)` : p.opened]
  ];
  const drop = p.unseen.length
    ? `<div class="nx"><div><b>${many(p.unseen.length, "planned spot")} not seen in game</b><small>Walk past them, or take them out of the plan.</small></div><button class="btn" data-click="dropSpots()">Remove</button></div>`
    : "";
  const log = seen.log.length ? `<div>${secI("Just now")}<div class="lg9">${seen.log.map((x) => `<div>${esc(x.text)}</div>`).join("")}</div></div>` : "";
  return `${head}<div class="facts">${rows.map(([l, v]) => `<div><span>${l}</span><b>${v}</b></div>`).join("")}</div>${drop}${log}`;
}
const PROMISE = `<div>${secI("What it does")}<ul class="pr9">
  <li class="y">Reads your own island: level, buildings, plants, animals, laborers and the chests you open.</li>
  <li class="y">Hands that to this page, on your PC only. Signed in, your plan is kept with your account like before.</li>
  <li class="n">Only listens. It sends nothing to the game, changes nothing and does not touch the game's memory or files. A build that could is refused automatically.</li>
  <li class="n">Does not pass on chat, other players or the names of your characters.</li>
</ul><div class="sub8">Albion's technical lead on such programs: <a href="${RULES}" target="_blank" rel="noopener">“As long as you just look and analyze we are ok with it.”</a> That is why this one can only look. It is still not an official program, and nobody but Sandbox Interactive can promise anything. The <a href="${SOURCE}" target="_blank" rel="noopener">source code</a> is public.</div></div>`;
const body = () => `${state === "on" ? live() : setup()}${PROMISE}${state === "on" || remembered() ? '<button class="tl8 rm" data-click="cutReader()">Disconnect</button>' : ""}`;

export function openReader() {
  openDr(`<div class="dr-h"><div><div class="t">Read from the game</div><div class="s">Your island fills itself while you play.</div></div><button class="x" data-click="closeDr()" title="Close"><span class="ms">close</span></button></div><div id="live9">${body()}</div>`);
}

/** Looks for the reader when it was connected before. */
export function startReader() {
  wait = 0;
  if (remembered()) dial(false);
  else show();
}
export function stopReader() {
  hangUp();
  state = "off";
  due = arrived = false;
  forget();
}

register({
  openReader,
  connectReader: () => dial(true),
  cutReader() {
    localStorage.removeItem(ON);
    stopReader();
    show();
    closeDr();
    redraw();
  },
  dropSpots() {
    const n = dropUnseen();
    save();
    redraw();
    show();
    toast(`${many(n, "spot")} removed.`);
  }
});
