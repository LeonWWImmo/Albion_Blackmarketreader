// Chests of the island shown (the player's own or the guild's): naming, filling from the game's
// chest log, the silver kept in a house or the bank.
import { CHEST_IMG } from "../core/data.js";
import { chestVal, storeVal, storedSum } from "../core/calc.js";
import { esc, fmt, icon } from "../core/format.js";
import { canEdit, chestRef, editGuild } from "../core/guild.js";
import { noteGuildLog } from "../core/guildStats.js";
import { itemOf, itemPrice } from "../core/market.js";
import { noteMove } from "../core/ledger.js";
import { bookLog, parseChestLog } from "../core/places.js";
import { P, S, ST, chOf, inGuild, is3dOn, storeOf, ui } from "../core/state.js";
import { loadChestItems } from "../core/items.js";
import { q, register } from "./actions.js";
import { clearSel, redraw, update } from "./app.js";
import { bankSays } from "./bank.js";
import { $, blk, closeDr, later, line8, openDr, row, secI } from "./kit.js";
import { noteLog } from "./regears.js";

/** Whether the chests on screen can be changed: one's own, or the guild's for its officers. */
export const canChange = () => !ui.visit || (inGuild() && canEdit());

/** What the player keeps something in is theirs, no test house any more (demo.js). */
function keepHouse(key) {
  const [, i] = /^farm(\d+)$/.exec(key) ?? [];
  if (i) delete P[S.city].farm[i]?.demo;
}
/** Changes one place's chests, in the own plan or the guild's. */
export function editStore(key, change) {
  if (!canChange()) return;
  if (inGuild()) editGuild((doc) => change((doc.st[key] ??= { chests: [] }), doc));
  else {
    change(storeOf(key));
    keepHouse(key);
  }
  update();
}

/** Changes one chest: change(chest, its number, the place, the guild's plan). In a newer plan of the guild it is found again. */
function editChest(key, j, change) {
  const find = inGuild() ? chestRef(key, j) : () => j;
  editStore(key, (s, doc) => {
    const at = find(doc);
    if (s.chests[at]) change(s.chests[at], at, s, doc);
  });
}

/** Loads names and prices of new items in the chests shown, then draws again. */
export async function fillChestPrices(keys) {
  try {
    if (!(await loadChestItems(ui.region, ST[S.city], keys))) return;
    redraw();
    // the open chest shows them too, unless the player is typing in it
    if ($("#drawer.show #logIn")?.value === "" && !$("#drawer").contains(document.activeElement)) openChest(...shown);
  } catch {
    // no names or prices right now: the items stay without a value
  }
}

const BANK_TIERS = [3e6, 10e6, 25e6, 60e6, 150e6];
/** How much gold lies in front of the bank in the 3D view, 0 to 5. */
export function bankTier() {
  if (ui.visit && !inGuild()) return 0;
  const v = storedSum(S.city);
  return BANK_TIERS.filter((x) => v >= x).length;
}

/** What stands in a house when one looks inside (3D view). */
export function roomOf(kind, i) {
  const chests = ST[S.city]?.[kind + i]?.chests ?? [];
  return {
    vault: inGuild(),
    canAdd: canChange(),
    chests: chests.map((c) => {
      const v = chestVal(c);
      return { n: esc(c.n), sub: v ? fmt(v) : "empty", fill: Object.values(c.items).some((n) => n > 0) ? 1 : 0 };
    })
  };
}

/** Opens chest j of a place, or adds one (j = -1). */
export function chestAt(key, j) {
  if (ui.visit && !inGuild()) return;
  if (j < 0) j = addChest(key);
  else openChest(key, j);
  if (j >= 0) later(() => ui.view?.chestLid(j), 60);
}
export const roomChest = (kind, i, j) => chestAt(kind + i, j);

const countItems = (c) => Object.values(c.items).filter((n) => n > 0).length;

export function chests8(key) {
  const s = storeOf(key);
  const v = s.chests.reduce((a, c) => a + chestVal(c), 0);
  const add = canChange() ? `<button class="ln fr" data-click="chestAt('${key}',-1)"><span class="pl"><span class="ms">add</span></span><span class="tx"><b>Add a chest</b></span></button>` : "";
  return `<div>${secI("Chests", "Click a chest in the room or here. Paste its log from the game to fill it.", v ? fmt(v) : "")}<div class="lst">${s.chests
    .map((c, j) => {
      const n = countItems(c);
      return line8(CHEST_IMG, esc(c.n), n ? `${n} item${n > 1 ? "s" : ""}` : "Empty", `<b class="num">${n ? fmt(chestVal(c)) : ""}</b>`, `chestAt('${key}',${j})`);
    })
    .join("")}${add}</div></div>${ui.visit || chOf(S.ch).money ? "" : silverRow(key, s.silver)}`;
}

const silverRow = (key, value) => `<div>${secI("Silver", "The silver you keep in here. It counts in the ranking until our program reads your silver in the game.")}<div class="money"><label><input type="number" min="0" aria-label="Silver in here" value="${value || ""}" placeholder="0" data-change="setSilver('${key}',this.value)"></label></div></div>`;
function setSilver(key, value) {
  storeOf(key).silver = Math.max(0, Math.floor(+value) || 0);
  keepHouse(key);
  update();
}

// ---- one chest

const NAMES = ["Journals", "Resources", "Food", "Seeds", "Gear"];

export function renameChest(key, j, name) {
  const v = String(name).trim().slice(0, 24);
  if (v)
    editChest(key, j, (c) => {
      c.n = v;
    });
  const field = $("#chestN");
  if (field) field.value = storeOf(key).chests[j].n;
  $("#chips9")?.remove();
  if (is3dOn() && ui.view.room()) later(() => ui.view?.chestLid(j), 80);
}

/** Adds a chest and opens it; returns its number, -1 when it is not allowed. */
export function addChest(key, open = true) {
  if (!canChange()) return -1;
  const id = Math.random().toString(36).slice(2, 10);
  editStore(key, (s) => {
    let n = s.chests.length + 1;
    while (s.chests.some((c) => c.n === `Chest ${n}`)) n++;
    s.chests.push({ ...(inGuild() && { id }), n: `Chest ${n}`, items: {}, seen: [] });
  });
  const j = storeOf(key).chests.length - 1;
  if (open) {
    openChest(key, j);
    if (innerWidth > 700) $("#chestN")?.select();
  }
  return j;
}

/** Suggested names, the chest log and removing it: in the drawer, or on the page of the bank (`where`). */
export function chestForm(key, j, msg, where = "chest") {
  const c = storeOf(key).chests[j];
  const at = `'${key}',${j}`;
  const chips = /^Chest \d+$/.test(c.n) ? `<div class="chips9" id="chips9">${NAMES.map((n) => `<button data-click="renameChest(${at},'${n}')">${n}</button>`).join("")}</div>` : "";
  const log = blk(
    "Paste the chest log",
    `<textarea id="logIn" class="login" placeholder="In game: open the chest, Log, Copy. Then paste here."></textarea><div class="lg8"><button class="btn primary" data-click="addLog(${at},'${where}')">Add to chest</button>${msg ? `<span class="note">${msg}</span>` : ""}</div><div class="note">Items taken out count as minus. The same lines pasted twice count once.</div>`
  );
  return { chips, log, cut: `<button class="tl8 rm" data-click="cutChest(${at})">Remove chest</button>` };
}

/** What the chest drawer shows. */
let shown = [];
export function openChest(key, j, msg = "") {
  shown = [key, j, msg];
  const c = storeOf(key).chests[j];
  if (!c) return;
  const at = `'${key}',${j}`;
  const items = Object.entries(c.items)
    .filter(([, n]) => n > 0)
    .map(([k, n]) => ({ k, n, o: itemOf(k), p: itemPrice(k) }))
    .sort((a, b) => (b.p || 0) * b.n - (a.p || 0) * a.n);
  const edit = canChange();
  // the player's own price can be changed again; emptied, the market's counts
  const priced = (x) =>
    inGuild() || (x.p != null && S.px?.[x.k] == null)
      ? x.p != null ? `<b>${fmt(x.p * x.n)}</b>` : ""
      : `<input class="pin" type="number" min="0" placeholder="price" aria-label="Price each" value="${S.px?.[x.k] ?? ""}" data-change="setItemPrice(${q(x.k)},this.value,${at})">`;
  const title = edit ? `<label><input id="chestN" maxlength="24" value="${esc(c.n)}" aria-label="Chest name" spellcheck="false" data-change="renameChest(${at},this.value)" data-enter=""><span class="ms">edit</span></label>` : `<b>${esc(c.n)}</b>`;
  let h = `<div class="dr-h"><img src="${icon(CHEST_IMG, 96)}" alt=""><div class="cn9">${title}<div class="s">${items.length ? `${items.length} item${items.length > 1 ? "s" : ""}, ${fmt(chestVal(c))}` : "Empty"}</div></div><button class="x" data-click="closeDr()" title="Close"><span class="ms">close</span></button></div>`;
  const form = edit ? chestForm(key, j, msg) : null;
  if (form) h += form.chips + form.log;
  h += blk(
    "In this chest",
    items.length
      ? `<div class="list">${items.map((x) => row(x.o.img, `${x.n}× ${esc(x.o.n)}${x.o.e ? ` .${x.o.e}` : ""}`, x.p == null ? "No price yet" : !inGuild() && S.px?.[x.k] != null ? `Your price, ${fmt(x.p * x.n)} together` : `${fmt(x.p)} each`, priced(x), "")).join("")}</div>`
      : `<div class="dim">Nothing in here yet.</div>`
  );
  openDr(h + (form?.cut ?? ""));
}

/** Books the pasted log into a chest and says what came of it. */
export function pasteLog(key, j, text) {
  const rows = parseChestLog(text);
  if (!rows.length) return "No log lines found. Copy the log in game and paste it here.";
  let fresh = [];
  let regears = "";
  editChest(key, j, (c, at, s, doc) => {
    fresh = bookLog(c, rows);
    if (doc) {
      regears = noteLog(doc, key, at, fresh);
      noteGuildLog(doc, key, c.n, fresh);
    } else for (const r of fresh) if (r.at) noteMove(r.k, r.n, { ch: S.ch, c: S.city, h: key, b: c.n }, r.at);
  });
  void fillChestPrices();
  return `${fresh.length} of ${rows.length} lines added${fresh.length < rows.length ? " (the rest were in already)" : ""}.${regears}`;
}
function addLog(key, j, where) {
  const field = $(where === "bank" ? "#bank9 #logIn" : "#drawer #logIn");
  const msg = pasteLog(key, j, field.value);
  field.value = "";
  if (where === "bank") bankSays(msg);
  else openChest(key, j, msg);
}

function cutChest(key, j) {
  const c = storeOf(key).chests[j];
  if (countItems(c) && !confirm(`Remove "${c.n}" with everything in it?`)) return;
  editChest(key, j, (_, at, s, doc) => {
    s.chests.splice(at, 1);
    if (!doc) return;
    // regears in it are gone, single pieces in it are missing, the chests behind it moved up
    doc.rg = doc.rg.filter((r) => r.h !== key || r.j !== at);
    for (const r of doc.rg)
      for (const p of [r, ...r.p]) {
        if (p.h !== key) continue;
        if (p.j === at) {
          delete p.h;
          delete p.j;
        } else if (p.j > at) p.j--;
      }
  });
  closeDr();
}

register({
  chestAt,
  renameChest,
  addLog,
  cutChest,
  openChest,
  setSilver,
  setItemPrice(k, price, key, j) {
    if (+price > 0) (S.px ??= {})[k] = +price;
    else if (S.px) delete S.px[k];
    update();
    openChest(key, j);
  }
});
