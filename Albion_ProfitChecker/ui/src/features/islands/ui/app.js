// The Islands page: what is open, what gets drawn again after a change, keys and the clock.
import { S, TIMERS, cv, flushSave, inGuild, is3dOn, save, ui } from "../core/state.js";
import { register } from "./actions.js";
import { escapeBank, renderBank } from "./bank.js";
import { closeCv, cvBack, cvBody, cvFrom, cvGo, cvHead, cvMap, openCv } from "./chestView.js";
import { esc } from "../core/format.js";
import { $, $$, closeDr, closePop, later, pop8, swRow, toast } from "./kit.js";
import { islandHTML, merchantHTML, spotHTML } from "./panel.js";
import { closeSea, leaveSea, seaData, seaHTML } from "./sea.js";
import { ghostTry } from "./spots.js";
import { TAB_RENDER } from "./tables.js";
import { renderBell, scheduleNotes } from "./remind.js";
import { storedHTML } from "./stored.js";
import { renderDemo, renderPointer } from "./demo.js";
import { hallKey, leaveGuildHall, renderGuildHall } from "./guildHall.js";
import { asksRegear, closeAskRegear } from "./regearAsk.js";
import { backFight, picksFight } from "./regearFight.js";
import { closeHall, stepKill } from "./hall.js";
import { closeReader } from "./live.js";
import { closeRank } from "./ranking.js";
import { boardHTML } from "./today.js";
import { renderHeat, renderNav, viewPop } from "./view.js";
import { visitHTML } from "./visit.js";
import { afterAsk, asking, closeAsk, myName } from "./who.js";

// ---- drawing

const PANELS = ["merchant", "board"];
/** Closes whatever the panel shows, without drawing. */
export function clearSel() {
  S.sel = null;
  for (const k of PANELS) S[k] = false;
}

/** After a change on the island: the 3D view, the panel, the stored plan. */
export function update() {
  if (ui.trial) return;
  ui.view?.sync();
  renderIns();
  save();
  scheduleNotes();
}

/** After a change that touches every number (premium, focus, another island). */
export function renderAll() {
  save();
  redraw();
}
/** Draws everything on screen again without storing: new prices came, nothing was changed. */
export function redraw() {
  ui.view?.sync();
  renderIns();
  renderTab();
  scheduleNotes();
}

/** The table of the tab that is open; the others are drawn when they open. */
export function renderTab() {
  TAB_RENDER[S.tab]?.();
}

export function setTab(tab) {
  if (S.tab === tab) return;
  S.tab = tab;
  $$(".view").forEach((v) => v.classList.toggle("on", v.id === `view-${tab}`));
  ui.view?.wake();
  renderPointer();
  renderTab();
}

const silverList = () => S.heat === "stored" && !S.sel && !PANELS.some((k) => S[k]);
const panelHTML = () => (silverList() ? storedHTML() : ui.visit ? visitHTML() : S.board ? boardHTML() : S.merchant ? merchantHTML() : S.sel ? spotHTML() : islandHTML());
const FIELD = /^(INPUT|TEXTAREA|SELECT)$/;
let shown = "";

/** The field the player is in, until its change was taken over: a redraw would throw away what they typed. */
let editing = null;
/** A redraw was left out because of it. */
let stale = false;
/** The panel catches up this long after the field is left: a button that was clicked to leave it still works. */
const CATCH_UP_MS = 400;
/** Draws the panel. A field being typed in is left alone unless `force` is set. */
export function renderIns(force = false) {
  document.body.dataset.city = S.city; // the city look wears it (cityColors.css)
  renderBank();
  renderGuildHall();
  const el = $("#ins");
  if (!el) return;
  const field = document.activeElement;
  const typing = !force && field && el.contains(field) && FIELD.test(field.tagName);
  const chests = S.cv && !S.sea;
  if (typing && chests && field.id === "cvQ") {
    $("#cvR").innerHTML = cvBody();
    cvMap();
    return;
  }
  if (typing && (S.sea || chests)) return;
  const key = chests ? ["cv", cv.tab, cv.house, cv.open?.j, !!cv.draft, inGuild(), S.city].join() : JSON.stringify([S.sea, S.city, S.sel, PANELS.map((k) => S[k]), !!ui.visit, silverList()]);
  if (typing && field === editing && key === shown) return void (stale = true);
  stale = false;
  const top = key === shown ? el.scrollTop : 0;
  shown = key;
  el.innerHTML = chests ? `${cvHead()}<div id="cvR">${cvBody()}</div>` : S.sea ? seaHTML() : panelHTML();
  el.scrollTop = top;
  renderNav();
  renderDemo();
  if (chests) cvMap();
  if (S.sea && ui.view?.inSea()) ui.view.seaSet(seaData());
}
/** Draws the panel even while a field has the focus. */
export const redrawIns = () => renderIns(true);

// ---- opening things

export function selectSpot(kind, i) {
  if (S.cv) return cvGo(kind + i);
  clearSel();
  S.sel = [kind, i];
  update();
}
export function deselect() {
  clearSel();
  update();
}
/** Back from a spot: the panel of the island, and the whole island in view. */
export function goBack() {
  const far = is3dOn() && S.sel;
  deselect();
  if (far) ui.view.fit();
}
export function openMerchant() {
  if (ui.visit) return;
  clearSel();
  S.merchant = true;
  update();
}

export function switchCity(city) {
  cv.open = cv.house = cv.draft = null;
  leaveSea();
  S.city = city;
  clearSel();
  closePop();
  renderAll();
}

// ---- settings

export function setPrem(on) {
  if (S.premium === on) return;
  S.premium = on;
  if (!on) {
    S.waterPrev = S.water;
    S.water = false;
  } else if (S.waterPrev != null) S.water = S.waterPrev;
  settingChanged();
}
export function setWater(on) {
  S.water = on;
  settingChanged();
}
function setFirst(on) {
  S.first = on;
  settingChanged();
}
function setSellMode(mode) {
  S.sellMode = mode;
  settingChanged();
}
function settingChanged() {
  renderAll();
  const p = $("#pop8.show .set8");
  if (p) p.outerHTML = settingsHTML();
}
const settingsHTML = () =>
  `<div class="set8">${ui.visit ? "" : `<button class="lk8" data-click="closePop();changeWho()"><span>Player name</span><em>${esc(myName()) || "Add yours"}</em><span class="ms">chevron_right</span></button>`}${swRow(S.premium, "Premium", "Double harvest, 4 % tax", `setPrem(${!S.premium})`)}${swRow(S.first, "First island", "Much cheaper to buy", `setFirst(${!S.first})`)}
  <div class="srow"><div><b>Sell with</b><small>Orders pay more, instant pays now</small></div><div class="seg">${[["order", "Order"], ["instant", "Instant"]].map(([v, l]) => `<button class="${S.sellMode === v ? "on" : ""}" data-click="setSellMode('${v}')">${l}</button>`).join("")}</div></div>
  <button class="lk8" data-click="closePop();openSpecs()"><span>Your farming specs</span><em></em><span class="ms">chevron_right</span></button></div>`;

register({
  update,
  selectSpot,
  goBack,
  setPrem,
  setWater,
  setFirst,
  setSellMode,
  closePop,
  closeDr,
  switchCity,
  openSettings: (btn) => pop8(btn, settingsHTML(), 300),
  setDetail(open) {
    S.detail = open;
    save();
  },
  showAll() {
    S.all8 = !S.all8;
    renderIns();
  },
  zoom: (k) => ui.view?.zoom(k),
  fitIsland: () => ui.view?.fit()
});

// ---- keys, clicks beside things, the clock

function onKey(e) {
  const typing = FIELD.test(e.target.tagName || "");
  const drawer = $("#drawer").classList.contains("show");
  if ((e.key === "/" && !typing) || ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k")) {
    const field = $("#bankQ, #rankQ") ?? (S.tab !== "island" ? $(`#view-${S.tab} input.search`) : null);
    if (!field && (S.tab !== "island" || S.sea || drawer)) return;
    e.preventDefault();
    if (!field && !S.cv) openCv();
    (field || $("#cvQ"))?.focus();
    return;
  }
  if (!typing && (e.key === "ArrowLeft" || e.key === "ArrowRight") && stepKill(e.key === "ArrowLeft" ? -1 : 1)) return e.preventDefault();
  if (!typing && !asksRegear() && !picksFight() && hallKey(e)) return e.preventDefault();
  if (e.key !== "Escape") return;
  if (asking()) return closeAsk();
  if (asksRegear()) return closeAskRegear();
  if (picksFight()) return backFight();
  if ($("#con9")) return closeReader();
  if ($("#hall9")) return closeHall();
  if ($("#guild9")) return typing && e.target.id !== "hallWhy" ? e.target.blur() : leaveGuildHall();
  if (escapeBank()) return;
  if ($("#rank9")) return closeRank();
  if ($("#pop8.show")) return closePop();
  if (drawer) return closeDr();
  if (S.cv) return escapeChests(typing, e.target);
  if (typing) return e.target.blur();
  if (S.sea) return void closeSea();
  deselect();
}
/** One step back in the chest view: search, new regear, chest or house, the view itself. */
function escapeChests(typing, field) {
  if (cv.q) {
    cv.q = "";
    if (typing) field.blur();
    redrawIns();
  } else if (typing) field.blur();
  else if (cv.draft) {
    cv.draft = null;
    renderIns();
  } else if (cv.open || cv.house) cvBack();
  else if (cv.from) cvFrom();
  else closeCv();
}

/** Listens until the signal ends it. */
export function bindApp(signal) {
  const opts = { signal };
  document.addEventListener("keydown", onKey, opts);
  document.addEventListener(
    "pointerdown",
    (e) => {
      if (!e.target.closest("#pop8, [data-pop]")) closePop();
      if (S.tab === "island" && !e.target.closest("#view8, #bView")) viewPop(false);
    },
    opts
  );
  // hovering a choice in the panel shows it on the island
  const panel = $("#ins");
  panel.addEventListener("pointerover", (e) => {
    const btn = e.pointerType === "mouse" && e.target.closest("button[data-click]");
    if (!btn || btn.contains(e.relatedTarget)) return;
    ui.view?.ghostOff();
    ghostTry(btn);
  }, opts);
  const edits = { ...opts, capture: true }; // before the change is taken over, which draws again
  for (const type of ["focusin", "input"]) panel.addEventListener(type, (e) => (editing = FIELD.test(e.target.tagName) ? e.target : null), edits);
  panel.addEventListener("change", () => (editing = null), edits);
  panel.addEventListener("focusout", () => {
    editing = null;
    if (stale) later(() => stale && renderIns(), CATCH_UP_MS);
  }, edits);
  for (const type of ["pointerleave", "click"]) panel.addEventListener(type, () => ui.view?.ghostOff(), opts);
  addEventListener("pagehide", flushSave, opts);
  // the timers count down once a minute, only while someone looks
  const clock = setInterval(() => {
    if (document.hidden || S.tab !== "island" || !Object.values(TIMERS).some((t) => Object.keys(t).length)) return;
    ui.view?.sync();
    renderIns();
  }, 60000);
  signal.addEventListener("abort", () => clearInterval(clock));
}

/** The first look at the page: what is stored, on the island tab. */
export function firstDraw() {
  shown = "";
  $("#view-island").classList.add("on");
  renderBell();
  renderIns();
  if (S.heat === "stored") S.heat = null; // the page opens with the normal view
  if (S.heat) renderHeat();
  scheduleNotes();
}
const HINT_KEY = "bmr-islands-hint";
/** Covers the 3D view while an island is being built. */
export const islandLoading = () => $("#loader")?.classList.remove("off");
/** Hides the loading picture once the island stands. */
export function islandReady() {
  $("#loader")?.classList.add("off");
  if (!ui.root || ui.visit || localStorage.getItem(HINT_KEY)) return;
  later(() => {
    if (asking()) return afterAsk(islandReady); // one thing at a time
    localStorage.setItem(HINT_KEY, "1");
    ui.view?.wave();
    toast(`<b>${innerWidth <= 700 ? "Tap" : "Click"} any field, house or sign.</b> Zoom into a house to look inside.`, 7000);
    // in the way of whoever has started already
    ui.root.addEventListener("pointerdown", () => $("#toast8").classList.remove("show"), { once: true });
  }, 1400);
}
