// The guild's sets, in the hall: what an officer gives when somebody died in the wrong gear, or without the potions. A set
// has a name, up to 12 items and how many of each; one can be made from the gear of a regear.
import { COUNTS_FIRST, SLOT_NAMES, countOf } from "../../../../api/_lib/regears.js";
import { esc, fmt } from "../core/format.js";
import { editGuild, guild } from "../core/guild.js";
import { ui } from "../core/state.js";
import { q, register } from "./actions.js";
import { fillChestPrices } from "./chests.js";
import { findItems, hall, nameOf, pic, pieceHTML, plural, price, slotName, tierOf } from "./hallKit.js";
import { $ } from "./kit.js";

const ITEMS_MAX = 12;
const NAME_MAX = 20;
/** The set being made or changed: { was: its name before, n, p: [{ k, n }] }; null = the list of them. */
let draft = null;
export const resetSets = () => (draft = null);
export const editsSet = () => !!draft;

/** How many of it a set starts with: potions and food as the guild gives them. */
export function usualCount(key) {
  const { po, fo } = guild.doc.ru ?? {};
  return { Potion: po ?? COUNTS_FIRST.Potion, Food: fo ?? COUNTS_FIRST.Food }[slotName(key)] ?? 1;
}
export const piecesOf = (set) => set.items.map((k) => ({ k, n: set.c?.[k] ?? 1 }));
const worth = (pieces) => pieces.reduce((sum, p) => sum + price(p.k) * countOf(p), 0);

function formHTML() {
  const { was, n, p } = draft;
  const lacks = ["Potion", "Food"].filter((s) => p.length && !p.some((x) => slotName(x.k) === s));
  const line = (x, i) => `<div class="pl11">${pic(x.k, 1, 80)}<span class="tx"><b>${esc(nameOf(x.k))}</b><small>${[tierOf(x.k) && `T${tierOf(x.k)}`, SLOT_NAMES[slotName(x.k)]].filter(Boolean).join(", ")}</small></span><input class="qt10" type="number" min="1" max="999" value="${x.n}" aria-label="How many" data-change="setN(${i},this.value)"><button class="tl8 rm" data-click="setCut(${i})">Remove</button></div>`;
  const sum = worth(p);
  return `<div class="se12"><label><b>Name of the set</b><input class="inp" id="setNm" maxlength="${NAME_MAX}" autocomplete="off" placeholder="Tank, Healer, Scout" value="${esc(n)}" data-input="setName(this.value)" data-enter=""></label>
    <div><div class="sc11"><h4>What belongs to it</h4><span class="num">${sum ? fmt(sum) : ""}</span></div>${p.map(line).join("")}
    ${p.length < ITEMS_MAX ? `<input class="inp" id="setQ" type="search" autocomplete="off" aria-label="Add an item to the set" placeholder="${p.length ? (lacks.length ? `No ${lacks.map((s) => (s === "Food" ? "food" : "potions")).join(" and no ")} in it yet: add some` : "Add an item") : "Add an item, like Elder's Mace .1"}" data-input="setFind(this.value)"><div class="lst" id="setHits"></div>` : ""}</div>
    <div class="ac12"><button class="btn primary" id="setOk" data-click="setSave()" ${p.length && n.trim() ? "" : "disabled"}>Save the set</button><button class="tl8" data-click="setBack()">Back</button>${was ? `<button class="tl8 rm" data-click="setDrop()">Delete the set</button>` : ""}</div></div>`;
}
const cardHTML = (s) => {
  const pieces = piecesOf(s);
  const sum = worth(pieces);
  return `<button class="st12" data-click="editSet(${q(s.n)})"><span><b>${esc(s.n)}</b><small>${pieces.length ? `${plural(pieces.length, "item")}${sum ? `, ${fmt(sum)}` : ""}` : "Empty"}</small></span><span class="pc12">${pieces.slice(0, 8).map((p) => pieceHTML(p, 80)).join("")}</span></button>`;
};
export function setsHTML() {
  if (draft) return `<div class="ru12">${formHTML()}</div>`;
  const { sets } = guild.doc;
  return `<div class="ru12"><div class="hd12"><b>Sets of your guild</b><small>Given instead of what was lost, when somebody died in the wrong gear.</small><button class="btn" data-click="editSet('')">New set</button></div>${sets.length ? `<div class="sg12">${sets.map(cardHTML).join("")}</div>` : ""}</div>`;
}

/** Opens the editor: a set of the guild, a new one, or a new one with the pieces of a regear in it. */
export function openSet(name, pieces = null) {
  const old = guild.doc.sets.find((s) => s.n === name);
  draft = { was: old ? name : "", n: old ? name : "", p: (pieces ?? (old ? piecesOf(old) : [])).slice(0, ITEMS_MAX).map((p) => ({ k: p.k, n: countOf(p) })) };
  hall.draw();
  $("#setNm")?.scrollIntoView({ block: "nearest" });
  if (!old) $("#setNm")?.focus();
  if (draft.p.length) void fillChestPrices(draft.p.map((p) => p.k)).then(() => ui.root && draft && hall.draw());
}
const change = (fn) => {
  if (!draft) return;
  fn(draft);
  document.activeElement?.blur();
  hall.draw();
};
function save() {
  const { was, p } = draft;
  const n = draft.n.trim().slice(0, NAME_MAX);
  if (!n || !p.length) return;
  const c = Object.fromEntries(p.filter((x) => x.n > 1).map((x) => [x.k, x.n]));
  const next = { n, items: p.map((x) => x.k), ...(Object.keys(c).length && { c }) };
  editGuild((doc) => {
    const at = doc.sets.findIndex((s) => s.n === was);
    if (at >= 0) doc.sets[at] = next;
    // another one with this name is replaced
    doc.sets = doc.sets.filter((s) => s === next || s.n !== n);
    if (at < 0) doc.sets.push(next);
  });
  draft = null;
  hall.draw();
}

register({
  setFind: (text) => void findItems(text, "setHits", "setAdd"),
  setName(text) {
    draft.n = text;
    $("#setOk").disabled = !text.trim() || !draft.p.length;
  },
  setAdd(k) {
    change((d) => {
      const same = d.p.find((x) => x.k === k);
      if (same) same.n++;
      else if (d.p.length < ITEMS_MAX) d.p.push({ k, n: usualCount(k) });
    });
    $("#setQ")?.focus();
    void fillChestPrices([k]);
  },
  setN: (i, n) => change((d) => (d.p[i].n = Math.min(999, Math.max(1, Math.floor(+n) || 1)))),
  setCut: (i) => change((d) => d.p.splice(i, 1)),
  setSave: save,
  setBack() {
    draft = null;
    hall.draw();
  },
  setDrop() {
    const { was } = draft;
    if (!confirm(`Delete the set "${was}"?`)) return;
    editGuild((doc) => {
      doc.sets = doc.sets.filter((s) => s.n !== was);
    });
    draft = null;
    hall.draw();
  }
});
