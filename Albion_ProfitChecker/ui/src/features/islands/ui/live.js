// The island fills itself while the player plays: the connection to our program on this PC (reader/ in the
// repo, a WebSocket on 127.0.0.1), what the page says about it, and the guide that sets it up.
import { api } from "../core/api.js";
import { esc } from "../core/format.js";
import { apply, characterFor, dropUnseen, forget, hangUp as islandOver, lastPlace, needsItems, progress, seen, setItems, take, waiting as unwritten } from "../core/reader.js";
import { S, save, setCh, ui } from "../core/state.js";
import { register } from "./actions.js";
import { redraw, renderIns, switchCity } from "./app.js";
import { fillChestPrices } from "./chests.js";
import { noteDay } from "./bank.js";
import { isDemo } from "./demo.js";
import { $, later, toast } from "./kit.js";
import { closeStage, openStage } from "./stage.js";

const ADDRESS = "ws://127.0.0.1:47655/";
/** Set once the program was connected: from then on the page looks for it by itself. */
const ON = "bmr-islands-reader";
/** Set once it was downloaded: the guide goes on with starting it. */
const GOT = "bmr-islands-program";
/** Programs before this one lose the island a moment after the player came to it. */
const OLDEST = 3;
/** The first program that reads the player's silver. */
const READS_MONEY = 4;
export const DOWNLOAD = "/download/blackmarketreader.exe";
const SOURCE = "https://github.com/LeonWWImmo/Albion_Blackmarketreader/tree/main/reader";
export const REGION = { eu: "Europe", us: "America", asia: "Asia" };

/**
 * "off", "hunting" (the guide is open and waits for the program), "looking" (connected before: tries by itself),
 * "browser" (the program is there, and the browser asks whether this page may reach it), "shut" (that question was
 * closed without an answer), "blocked" (the player said no to it), "found" (it answered), "asking" (it asks the
 * player), "no" (the player said no), "old" (a program from before this page) or "on".
 */
let state = "off";
/** The program's version. */
let version = 0;
let socket = null;
let wait = 0;
let turn = 0;
/** An island the player just came to: the page goes there too, once. */
let arrived = false;
let due = false;
/** The player wants to see the real island instead of the demo. */
let real = false;
/** What was read waits while something else than the player's own islands is on screen: the reading goes on. */
const held = () => !!ui.visit || ui.busy || (isDemo() && !real);
/** Something is read behind a demo: the button on the map says so. */
export const readBehind = () => state === "on" && isDemo() && !!seen.place?.city && !wrongServer();

/** Chrome and Edge ask before a page may talk to programs on the same PC, once the program is there. The answer they keep. */
let perm = null;
const MAY = "loopback-network";
/** A program on this PC answers at once: a connection that takes longer than this waits for the browser's question. */
const ASKS_AFTER_MS = 700;
async function watchBrowser() {
  if (perm) return;
  try {
    perm = await navigator.permissions.query({ name: MAY });
    perm.onchange = answered;
  } catch {
    perm = null; // a browser without this question
  }
}
/** The player answered the browser, in its question or later in its settings. */
function answered() {
  if (!ui.root || !["browser", "shut", "blocked"].includes(state)) return;
  if (perm.state === "granted") later(() => ["browser", "shut", "blocked"].includes(state) && dial(), 300); // the old connection may be dead by now
  else if (perm.state === "denied") blocked();
  else if (state === "blocked") {
    state = "shut";
    show();
  }
}
function blocked() {
  hangUp();
  state = "blocked";
  show();
}

const inWindows = () => /Windows/.test(navigator.userAgent);
const remembered = () => localStorage.getItem(ON) === "1";
const got = () => localStorage.getItem(GOT) === "1";
const wrongServer = () => state === "on" && seen.server && seen.server !== ui.region;

/** Whether the player still has to connect the game, and can on this device. */
export const canConnect = () => state !== "on" && inWindows();
/** For other parts of the page: is the reader there, the server the player is on, and the code of the character on its own island. */
export const readerSays = () => ({ on: state === "on", blind: state === "on" && version < READS_MONEY, focus: state === "on" ? seen.focus : null, server: state === "on" ? seen.server : null, who: (state === "on" && seen.place?.who) || "" });
const watching = new Set();
/** Calls back when that may have changed. */
export const onReader = (fn) => void watching.add(fn);
const onChange = () => watching.forEach((fn) => fn());

function dial() {
  hangUp();
  if (state !== "old") state = $("#con9") ? "hunting" : "looking";
  void watchBrowser();
  const ws = (socket = new WebSocket(ADDRESS));
  later(() => {
    if (ws !== socket || ws.readyState !== WebSocket.CONNECTING || perm?.state !== "prompt") return;
    state = "browser";
    show();
  }, ASKS_AFTER_MS);
  ws.onopen = () => {
    if (ws !== socket) return;
    if (state !== "old") state = "found";
    show();
    later(() => {
      if (ws !== socket || state !== "found") return;
      state = "old"; // it did not say who it is
      show();
    }, 1500);
  };
  ws.onmessage = (e) => {
    if (ws !== socket) return;
    let fact;
    try {
      fact = JSON.parse(e.data);
    } catch {
      return;
    }
    if (fact.e === "app") version = +fact.v || 0;
    if (fact.e === "app") return void meet(!(fact.v >= OLDEST) ? "old" : fact.ask ? "asking" : "on");
    if (state === "old") return;
    if (fact.e === "ok") return void meet("on");
    if (fact.e === "no") return void meet("no");
    if (state !== "on") return;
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
    if (state === "on") islandOver();
    if (perm?.state === "denied") state = "blocked";
    else if (state === "browser" && perm?.state === "prompt") state = "shut"; // asking again by itself would only annoy, and the browser blocks after a few times
    else if (state !== "no") {
      if (state !== "old") state = $("#con9") && got() ? "hunting" : remembered() ? "looking" : "off";
      if (state !== "off") again();
    }
    show();
  };
  show();
}
function meet(now) {
  state = now;
  if (now === "on") {
    wait = 0;
    localStorage.setItem(ON, "1");
    localStorage.setItem(GOT, "1");
  } else if (now === "no") localStorage.removeItem(ON);
  show();
}
/** Tries again: soon while the player is setting it up, else less and less often. */
function again() {
  const mine = ++turn;
  wait = Math.min(wait + 5000, 30000);
  later(
    () => {
      if (mine !== turn || socket || !ui.root || !($("#con9") ? got() : remembered())) return;
      document.hidden && !$("#con9") ? again() : dial();
    },
    $("#con9") ? 1200 : wait
  );
}
function hangUp() {
  turn++;
  const old = socket;
  socket = null;
  old?.close();
}

/** Brings the plan in line with what came in. */
async function work() {
  due = false;
  if (!ui.root) return;
  if (unwritten() || (real && lastPlace())) {
    if (held()) {
      show();
      return whenFree();
    }
    if (needsItems()) {
      try {
        setItems((await api.items()).list);
      } catch {
        due = true;
        return void later(work, 20000);
      }
      if (!ui.root || held()) return void work();
    }
    if (arrived || real) goThere(lastPlace());
    real = false;
    if (apply()) {
      save();
      redraw();
      void fillChestPrices();
      noteDay(10_000);
    }
  }
  show();
}
let looking = false;
/** Goes on once the player's own islands are on screen again. */
function whenFree() {
  if (looking) return;
  looking = true;
  later(() => {
    looking = false;
    if (held()) whenFree();
    else void work();
  }, 800);
}
/** On the way out: what waits behind a demo gets into the plan, it is the player's real island. */
export function settleReader() {
  if (!unwritten() || ui.visit || needsItems()) return;
  if (apply()) save();
}
function goThere({ city, who }) {
  arrived = false;
  const id = characterFor(who);
  if (id === S.ch && city === S.city && !S.sea) return;
  setCh(id);
  switchCity(city);
}

// ---- what the page says about it

function status() {
  if (state === "browser") return ["warn", "Your browser asks you something", "Click Allow, then this page can reach our program."];
  if (state === "shut" || state === "blocked") return ["warn", "Your browser did not let this page through", "Click for the way out."];
  if (state === "asking") return ["warn", "Waiting for your yes", "Blackmarketreader.com on this PC asks whether this page may read along."];
  if (state === "old") return ["warn", "Your program is an old one", "Download the new one."];
  if (state !== "on") return ["", "Not connected", ""];
  if (wrongServer()) return ["warn", `You play on ${REGION[seen.server] ?? "another server"}`, `Pick ${REGION[seen.server] ?? "it"} as region at the top of this page.`];
  if (seen.changed) return ["warn", "Albion was updated", "The messages of the game changed. Download the program again. If that does not help, a new one is on its way."];
  if (!seen.server) return ["", "Waiting for Albion", "Start the game, or change the zone once."];
  if (!seen.place) return ["on", "Albion found", "Go to your island. Already there? Leave it once and come back."];
  if (seen.place.guild) return ["", "On a guild island", "Only your own islands are read for now."];
  if (seen.place.other) return ["", "On somebody else's island", "Nothing is read here."];
  if (readBehind()) return ["on", `Reading your real ${seen.place.city} island`, "In the background, while you look at the demo."];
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
  return [`${p.houses} of ${many(p.housesAll, "house")}`, many(p.farms, "farm"), p.boxesRead < p.boxes ? `${p.boxesRead} of ${p.boxes} chests opened` : many(p.opened, "chest")].join(", ");
}

function show() {
  const btn = $("#liveBtn");
  if (!btn) return;
  const [tone, title] = status();
  btn.className = `lb9 ${state === "on" ? tone || "wait" : tone}`;
  btn.title = title;
  btn.lastElementChild.textContent = state === "on" ? "Live" : "Connect game";
  if (S.tab === "island" && state === "on" && !S.sel && !S.cv) renderIns();
  drawGuide();
  onChange();
}

// ---- the guide: how far it is, on the way from the game to the island

const STEPS = ["Download", "Start", "Allow", "Albion", "Your island"];
/** The step the player is at; 5 = everything runs. */
function at() {
  if (state === "on") return seen.changed ? 0 : !seen.server || wrongServer() ? 3 : seen.place?.city ? 5 : 4;
  if (["browser", "shut", "blocked", "asking", "no"].includes(state)) return 2;
  return state !== "old" && got() ? 1 : 0;
}
const get = (label, className = "btn primary") => `<a class="${className}" href="${DOWNLOAD}" download data-click="gotReader()">${label}</a>`;
/** The browser's question, drawn as it looks, so everybody knows which one is meant. */
const browserAsks = () => `<div class="ask9" aria-hidden="true"><b>${esc(location.host)} wants to</b><span><svg viewBox="0 0 24 24"><polyline points="12,17 21,17 21,5 3,5 3,17 12,17 12,21 9,21 15,21"/></svg>Access other apps and services on this device</span><div><i class="yes">Allow</i><i>Block</i></div></div>`;
const waiting = (text) => `<div class="wt9"><i></i>${text}</div>`;

/** The step on screen: its title, what to do, and the button for it. */
function stepHTML(n) {
  const [, title, text] = status();
  const say = (head, body, action = "") => `<h2>${head}</h2><p>${body}</p>${action}`;
  if (!inWindows() && state !== "on") return say("Open this page on your PC", "Your island is read on the Windows PC you play Albion on. There it takes about two minutes.");
  if (n === 0) {
    if (state === "old" || seen.changed) return say(title, text, get("Download"));
    return say("Bring your real island here", "Get our small Windows program. It reads your island while you play, and this page fills itself.", `${get("Download for Windows")}<button class="tl9" data-click="gotReader()">I have it already</button>`);
  }
  if (n === 1)
    return say(
      "Start the program",
      "Open <b>blackmarketreader.exe</b> in your downloads. This page notices by itself.",
      `${waiting("Waiting for it")}<details class="hp9"><summary>Windows shows a warning?</summary><ul><li><b>“Windows protected your PC”:</b> the program is new and not signed yet. Click More info, then Run anyway.</li><li><b>“Do you want to allow this app to make changes?”</b> Windows lets only administrators listen to the network. Click Yes.</li><li><b>Your browser asks about apps on your device:</b> that is this program. Click Allow.</li></ul></details>${get("Download it again", "tl9")}`
    );
  if (n === 2) {
    if (state === "browser") return say("Click Allow in your browser", "At the top left your browser asks this. Without your yes this page cannot reach our program.", `${browserAsks()}${waiting("Waiting for your click")}<button class="tl9" data-click="connectReader()">I don't see the question</button>`);
    if (state === "shut") return say("Almost there", "The question from your browser was closed. Bring it back and click Allow.", `${browserAsks()}<button class="btn primary" data-click="connectReader()">Ask me again</button>`);
    if (state === "blocked")
      return say(
        "Your browser blocks our program",
        "You clicked Block, that happens. Two clicks fix it:",
        `<ol class="fix9"><li>Click the icon left of <b>${esc(location.host)}</b>, at the very top in the address bar.</li><li>Switch on <b>Apps on device</b>. This page notices by itself.</li></ol><button class="btn primary" data-click="retryBrowser()">${stuck ? "Still blocked. Try again" : "Try again"}</button><details class="hp9"><summary>I can't find it</summary><ul><li>Click the same icon, then <b>Site settings</b>. Find <b>Apps on device</b> in the list and pick <b>Allow</b>.</li><li>Not there either? Click <b>Reset permissions</b> on that page, come back here and click Try again. Your browser asks once more.</li></ul></details>`
      );
    if (state === "no") return say("You said no", "Then nothing is read. Changed your mind?", '<button class="btn primary" data-click="connectReader()">Ask me again</button>');
    return say("Click Allow in the program", "It asks whether this page may read along. Its window is in front, or behind your browser.", waiting("Waiting for your yes"));
  }
  if (n === 3) {
    if (wrongServer()) return say(title, "This page shows another server.", `<button class="btn primary" data-click="switchServer('${seen.server}')">Switch to ${REGION[seen.server]}</button>`);
    return say("Start Albion", "Playing already? Change the zone once, then the program finds it.", waiting("Waiting for Albion"));
  }
  if (n === 4) return say(seen.place ? title : "Go to your island", seen.place ? `${text} Go to your own one.` : "Already there? Leave it once and come back.", waiting("Waiting for your island"));
  const p = progress();
  const facts = [
    [`${p.houses}<i>/${p.housesAll}</i>`, "Houses"],
    [p.farms, "Farms"],
    [p.growing, "Plants, animals"],
    [p.laborers, "Laborers"],
    [p.opened, "Chests"]
  ];
  const drop = p.unseen.length ? `<button class="tl9" data-click="dropSpots()">Remove ${many(p.unseen.length, "planned spot")} not seen in game</button>` : "";
  return say(
    `This is your ${seen.place.city} island`,
    "Walk around and open your chests: the game only shows what is near you.",
    `<div class="fc9">${facts.map(([v, l]) => `<div><b>${v}</b><span>${l}</span></div>`).join("")}</div>${seen.log.length ? `<div class="lg9" role="status">${esc(seen.log[0].text)}</div>` : ""}<button class="btn primary" data-click="showReal()">Show me</button>${drop}`
  );
}

/** The player tried again and it is still blocked. */
let stuck = false;
let drawn = "";
function drawGuide() {
  const el = $("#con9");
  if (!el) return;
  const n = at();
  el.dataset.at = n;
  const bar = $("#con9 .pg9");
  bar.setAttribute("aria-valuenow", n);
  bar.setAttribute("aria-valuetext", n < 5 ? `Step ${n + 1} of 5: ${STEPS[n]}` : "Connected");
  [...bar.children].forEach((s, i) => (s.className = i < n ? "done" : i === n ? "now" : ""));
  $("#con9 .nd9.a small").textContent = n > 3 ? REGION[seen.server] : "The game";
  $("#con9 .nd9.i small").textContent = n === 5 ? seen.place.city : "On this page";
  $("#cutRd").hidden = state !== "on" && !remembered();
  const html = stepHTML(n);
  if (html === drawn) return;
  const old = $("#con9 .stp9");
  const same = old.dataset.n === String(n); // new numbers come without the entrance
  const open = !!old.querySelector("details[open]");
  drawn = html;
  old.innerHTML = html;
  old.dataset.n = n;
  if (open && same) old.querySelector("details")?.setAttribute("open", "");
  if (same) return;
  old.classList.remove("in");
  void old.offsetWidth;
  old.classList.add("in");
}

/** Opens the guide; from the moment the program was downloaded, it finds it by itself. */
export function openReader() {
  if ($("#con9")) return;
  drawn = "";
  openStage("con9", "Connect Albion").innerHTML = `<button class="cl9" data-click="closeReader()" aria-label="Close"><span class="ms">close</span></button>
    <div class="cn9">
      <div class="wr9" aria-hidden="true">
        <div class="nd9 a"><i><span class="ms">swords</span></i><b>Albion</b><small></small></div><div class="ln9 one"></div>
        <div class="nd9 p"><i><img src="/apple-touch-icon.png" alt=""></i><b>Blackmarket<wbr>reader.com</b><small>On your PC</small></div><div class="ln9 two"></div>
        <div class="nd9 i"><i><img src="/picture/islands/ready.jpg" alt=""></i><b>Your island</b><small></small></div>
      </div>
      <div class="stp9"></div>
      <div class="pg9" role="progressbar" aria-label="Connecting" aria-valuemin="0" aria-valuemax="5">${STEPS.map((s) => `<span>${s}</span>`).join("")}</div>
      <div class="ft9"><span>Only listens. Never touches the game.</span><a href="/legal#reader" target="_blank" rel="noopener">What exactly is read</a><a href="${SOURCE}" target="_blank" rel="noopener">Source code</a><button id="cutRd" data-click="cutReader()">Disconnect</button></div>
    </div>`;
  drawGuide();
  if (!["on", "asking", "browser"].includes(state) && inWindows() && got()) dial();
  $("#con9 .stp9 :is(.btn, summary)")?.focus({ preventScroll: true });
}
export function closeReader() {
  if (!$("#con9")) return;
  closeStage("con9");
  if (["hunting", "old", "no", "browser", "shut", "blocked"].includes(state)) {
    const quiet = ["browser", "shut", "blocked"].includes(state); // the browser said no or asks: not again behind the player's back
    hangUp();
    state = remembered() && !quiet ? "looking" : "off";
    if (state === "looking") again();
    show();
  }
}

/** Looks for the program when it was connected before. */
export function startReader() {
  wait = 0;
  if (remembered()) dial();
  else show();
}
export function stopReader() {
  hangUp();
  state = "off";
  due = arrived = real = looking = false;
  forget();
}

register({
  openReader,
  /** From the demo to the real island: the one being read, or the guide that connects the game. */
  showReal() {
    if (!lastPlace()) return openReader();
    real = true;
    closeReader();
    void work();
  },
  closeReader,
  connectReader: dial,
  /** After the player changed the browser's settings; it asks again or lets the page through. */
  retryBrowser() {
    if (perm?.state !== "denied") {
      stuck = false;
      return dial();
    }
    stuck = true;
    show();
  },
  /** Downloaded, or there already: from now on the guide looks for it. */
  gotReader() {
    localStorage.setItem(GOT, "1");
    state = "off";
    dial();
  },
  switchServer: (region) => ui.pickRegion(region),
  cutReader() {
    localStorage.removeItem(ON);
    localStorage.removeItem(GOT);
    stopReader();
    show();
    closeReader();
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
