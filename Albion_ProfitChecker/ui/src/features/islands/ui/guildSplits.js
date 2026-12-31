// "Loot splits" in the guild hall: officers write down what the loot brought and who was there, see what is still to be
// paid, by split or by player, and tick it off. A member sees their own part only. The rules: api/_lib/lootSplits.js.
import { SHARE_MAX, isPaid, openSplits, owedByPlayer, owedTo, partOf, shareOut, unpaidOf } from "../../../../api/_lib/lootSplits.js";
import { parseLootLog } from "../../loot-split/core/lootLog.ts";
import { parseSilver } from "../../loot-split/core/valuation.ts";
import { ago, esc, fmt, fmtInt } from "../core/format.js";
import { canEdit, guild, me } from "../core/guild.js";
import { albion, connected, guildFights } from "../core/guildAlbion.js";
import { loadNames } from "../core/items.js";
import { itemPrice, taxRate } from "../core/market.js";
import { ui } from "../core/state.js";
import { q, register } from "./actions.js";
import { fillChestPrices } from "./chests.js";
import { channelOf } from "./guildChannel.js";
import { actSplit, hall, plural } from "./hallKit.js";
import { $, copyTxt, inf, toast } from "./kit.js";

const DONE_SHOWN = 5;
const FIGHTS_SHOWN = 12;
/** by: "split" or "player"; open: the split whose players are shown (undefined: the newest one that is not paid); all: every finished one; form: the one being written; log: the field for a chest log is open. */
const FRESH = { by: "split", open: undefined, all: false, form: null, log: false };
const view = structuredClone(FRESH);
export const resetSplits = () => Object.assign(view, structuredClone(FRESH));
/** Escape: closes the form; false when there is nothing to close. */
export function splitsBack() {
  if (!view.form) return false;
  Object.assign(view, { form: null, log: false });
  hall.draw();
  return true;
}
const all = () => guild.doc.ls ?? [];
const openId = () => (view.open === undefined ? openSplits(guild.doc)[0]?.id : view.open);
/** What the tab says: { n, sub }. */
export function splitsTab() {
  if (!canEdit()) {
    const owed = owedTo(guild.doc, me());
    return { n: owed.length, sub: owed.length ? `${fmt(owed.reduce((n, x) => n + x.part.v, 0))} for you` : "nothing open" };
  }
  const open = openSplits(guild.doc);
  return { n: open.length, sub: open.length ? `${fmt(unpaidOf(open).v)} to pay` : "all paid" };
}

// ---- the form

const newForm = () => ({ id: null, n: "", t: "", g: "10", no: "", p: [] });
const formParts = ({ p }) => p.map((x) => ({ w: x.w, s: Math.min(SHARE_MAX, Math.max(0, Math.floor(+x.s) || 0)), r: parseSilver(x.r) || undefined }));
const outcome = (form) => shareOut({ t: parseSilver(form.t), g: Math.min(100, Math.max(0, Math.floor(+form.g) || 0)), p: formParts(form) });
function sumText(form) {
  const { p, gv } = outcome(form);
  if (!parseSilver(form.t)) return "Say how much silver it brought.";
  if (!p.length) return "Say who was there.";
  const full = p.filter((x) => x.s === 100 && !x.r);
  return `${full.length ? `A full share is <b>${fmt(full[0].v)}</b>. ` : ""}The guild keeps <b>${fmt(gv)}</b>.`;
}
function fillHTML() {
  const { form, log } = view;
  const fights = connected() ? guildFights().slice(0, FIGHTS_SHOWN) : [];
  const names = guild.info.members.map((m) => m.name).filter((n) => !form.p.some((x) => x.w.toLowerCase() === n.toLowerCase()));
  const pick = fights.length
    ? `<select class="inp" id="lsF" aria-label="Everybody of a guild fight" data-change="lsFight(this.value)"><option value="">Everybody of a fight</option>${fights.map((f) => `<option value="${f.id}">${esc(`${new Date(f.startTime).toLocaleDateString("en-GB", { day: "numeric", month: "short" })}, ${f.ours.length} of us`)}</option>`).join("")}</select>`
    : "";
  return `<div class="fl13"><input class="inp" id="lsW" maxlength="24" autocomplete="off" list="lsNames" placeholder="Name, then Enter" aria-label="Add a player" data-enter="lsAdd()"><datalist id="lsNames">${names.map((n) => `<option value="${esc(n)}">`).join("")}</datalist><button class="btn" data-click="lsAdd()">Add</button>${pick}<button class="btn" aria-expanded="${log}" data-click="lsLog()">From a chest log</button></div>${
    log ? '<div class="lg13"><textarea id="lsL" class="login" aria-label="Chest log" placeholder="In game: open the chest with the loot, Log, Copy. Then paste here."></textarea><button class="btn primary" data-click="lsRead()">Read it</button><small>Everybody who put something in gets a share, and the loot is counted at market prices after tax.</small></div>' : ""}`;
}
function formHTML() {
  const { form } = view;
  const { p } = outcome(form);
  const rows = form.p.map((x, i) => `<div class="pr13"><b>${esc(x.w)}</b><label><input class="qt10" id="lsS${i}" type="number" min="0" max="${SHARE_MAX}" value="${esc(x.s)}" aria-label="Share of ${esc(x.w)} in percent" data-input="lsPart(${i},'s',this.value)">%</label><input class="inp" id="lsR${i}" inputmode="decimal" autocomplete="off" placeholder="Repairs" value="${esc(x.r)}" aria-label="Repairs of ${esc(x.w)}" data-input="lsPart(${i},'r',this.value)"><span class="num" id="lsV${i}">${fmt(p[i].v)}</span><button class="ib" data-click="lsOut(${i})" title="Take ${esc(x.w)} out"><span class="ms">close</span></button></div>`);
  return `<div class="fm13"><div class="hd10"><h3>${form.id ? "Change the loot split" : "New loot split"}</h3></div>
    <div class="tp13"><label>What was it<input class="inp" id="lsN" maxlength="40" autocomplete="off" placeholder="Roads on Friday" value="${esc(form.n)}" data-input="lsSet('n',this.value)"></label><label>Silver it brought<input class="inp" id="lsT" inputmode="decimal" autocomplete="off" placeholder="45m" value="${esc(form.t)}" data-input="lsSet('t',this.value)"></label><label>For the guild, %<input class="inp" id="lsG" type="number" min="0" max="100" value="${esc(form.g)}" data-input="lsSet('g',this.value)"></label><label>Note<input class="inp" id="lsNo" maxlength="200" autocomplete="off" placeholder="Pick it up in the guild hall" value="${esc(form.no)}" data-input="lsSet('no',this.value)"></label></div>
    <h4>Who was there <i>${form.p.length || ""}</i> ${inf("100% is a full share. Somebody who came late can get 50%. Repairs are paid back first, before the guild takes its part.")}</h4>${fillHTML()}
    ${rows.length ? `<div class="ps13">${rows.join("")}</div>` : ""}
    <div class="ft13"><span id="lsSum" role="status">${sumText(form)}</span><button class="btn" data-click="lsClose()">Back</button><button class="btn primary" data-click="lsSave()">${form.id ? "Save" : "Put it on the list"}</button></div></div>`;
}
/** The amounts while somebody types, without drawing the fields again. */
function paint() {
  const { form } = view;
  outcome(form).p.forEach((x, i) => {
    const el = $(`#lsV${i}`);
    if (el) el.textContent = fmt(x.v);
  });
  const sum = $("#lsSum");
  if (sum) sum.innerHTML = sumText(form);
}
function addNames(names) {
  const { form } = view;
  const seen = new Set(form.p.map((x) => x.w.toLowerCase()));
  const fresh = names.map((n) => n.trim().slice(0, 24)).filter((n) => n && !seen.has(n.toLowerCase()) && seen.add(n.toLowerCase()));
  form.p.push(...fresh.map((w) => ({ w, s: "100", r: "" })));
  return fresh.length;
}
/** Who put what in the chest, and what is still in it at market prices. */
async function readLog(text) {
  const rows = parseLootLog(text);
  if (!rows.length) return void toast("This is not a chest log. In game: open the chest, Log, Copy.", 6000);
  await loadNames().catch(() => {});
  const left = {};
  for (const r of rows) left[`${r.name}|${r.enchant}`] = (left[`${r.name}|${r.enchant}`] ?? 0) + r.amount;
  const items = Object.entries(left).filter(([, n]) => n > 0);
  await fillChestPrices(items.map(([k]) => k));
  if (!ui.root || !view.form) return;
  const n = addNames(rows.filter((r) => r.amount > 0).map((r) => r.player));
  const worth = Math.round(items.reduce((sum, [k, m]) => sum + m * (itemPrice(k) || 0), 0) * (1 - taxRate()));
  if (worth) view.form.t = String(worth);
  view.log = false;
  hall.draw();
  toast(`<b>${plural(items.length, "item")} worth about ${fmt(worth)}</b>, ${plural(n, "player")} added.`, 6000);
}

// ---- the list

function partHTML(s, x) {
  const got = x.r ? `<small>${fmt(x.r)} of it repairs</small>` : x.s === 100 ? "" : `<small>${x.s}% share</small>`;
  return `<div class="pl13 ${x.pd ? "on" : ""}"><button class="ck9" role="checkbox" aria-checked="${!!x.pd}" aria-label="${esc(x.w)} was paid" data-click="lsPay(${s.id},${q(x.w)},${!x.pd})">${x.pd ? '<span class="ms">check</span>' : ""}</button><span class="tx"><b>${esc(x.w)}</b>${x.pd && x.v ? `<small>${x.pb && x.pb !== x.w ? `Paid by ${esc(x.pb)}` : "Has it"}, ${ago(x.pd)}</small>` : got}</span><b class="num">${fmt(x.v)}</b></div>`;
}
function splitHTML(s) {
  const paid = s.p.filter((x) => x.pd).length;
  const open = openId() === s.id;
  const done = isPaid(s);
  const body = () => `<div class="bo13">${s.no ? `<p class="nn9">${esc(s.no)}</p>` : ""}<div class="pp13">${[...s.p].sort((a, b) => !!a.pd - !!b.pd || b.v - a.v).map((x) => partHTML(s, x)).join("")}</div>
    <div class="ac12">${done ? "" : `<button class="btn primary" data-click="lsPay(${s.id},'',true)">Everybody was paid</button>${channelOf() || guild.info.example ? `<button class="btn" data-click="lsPost(${s.id})">${s.m ? "Call who still gets something" : "Post it in Discord"}</button>` : ""}`}<button class="tl8" data-click="lsCopy(${s.id},this)">Copy as text</button>${paid && s.p.some((x) => x.pd && x.v) ? "" : `<button class="tl8" data-click="lsEdit(${s.id})">Change it</button>`}<button class="tl8 rm" data-click="lsDrop(${s.id})">Delete</button></div></div>`;
  return `<article class="sp13 ${done ? "done" : ""}"><button class="to13" aria-expanded="${open}" data-click="lsOpen(${s.id})"><span class="tx"><b>${esc(s.n)}</b><small>${ago(s.at)}, by ${esc(s.by)}${s.gv && s.g ? `, ${fmt(s.gv)} for the guild` : ""}</small></span><span class="pg13"><small>${done ? "Everybody was paid" : `${paid} of ${s.p.length} paid`}</small><i style="--w:${Math.round((paid / s.p.length) * 100)}%"></i></span><b class="num">${fmt(s.t)}</b><span class="ms">expand_more</span></button>${open ? body() : ""}</article>`;
}
function byPlayerHTML() {
  const list = owedByPlayer(guild.doc);
  return `<div class="pp13 by">${list.map((x) => `<div class="pl13"><span class="tx"><b>${esc(x.w)}</b><small>${plural(x.ids.length, "loot split")}</small></span><b class="num">${fmt(x.v)}</b><button class="btn" data-click="lsSettle(${q(x.w)},${x.v},${q(x.ids.join())})">Paid</button></div>`).join("")}</div>`;
}
function mineHTML() {
  const who = me();
  const list = all().filter((s) => partOf(s, who));
  const owed = owedTo(guild.doc, who);
  const sum = owed.reduce((n, x) => n + x.part.v, 0);
  const row = (s) => {
    const x = partOf(s, who);
    return `<div class="pl13 ${x.pd ? "on" : ""}"><span class="tx"><b>${esc(s.n)}</b><small>${ago(s.at)}, ${fmt(s.t)} between ${plural(s.c ?? s.p.length, "player")}${s.no ? `. ${esc(s.no)}` : ""}</small></span><b class="num">${fmt(x.v)}</b>${x.pd ? "<small>You have it</small>" : `<button class="btn primary" data-click="lsMine(${s.id})">I got it</button>`}</div>`;
  };
  return `<section class="ls13"><div class="hd10"><h3>${owed.length ? `You still get ${fmt(sum)} silver` : "Your part of the loot"}</h3></div>${list.length ? `<div class="pp13 by">${list.map(row).join("")}</div>` : '<p class="nn9">When your officers split the loot of a fight, your part shows up here.</p>'}</section>`;
}
export function splitsHTML() {
  if (!canEdit()) return mineHTML();
  if (view.form) return `<section class="ls13">${formHTML()}</section>`;
  const open = openSplits(guild.doc);
  const done = all().filter(isPaid);
  const due = unpaidOf(open);
  const seg = open.length ? `<div class="seg" role="group" aria-label="Show">${[["split", "By loot split"], ["player", "By player"]].map(([k, text]) => `<button class="${view.by === k ? "on" : ""}" aria-pressed="${view.by === k}" data-click="lsBy('${k}')">${text}</button>`).join("")}</div>` : "";
  const some = view.all ? done : done.slice(0, DONE_SHOWN);
  return `<section class="ls13"><div class="hd10"><h3>${open.length ? `${fmt(due.v)} silver to pay ${inf("Tick a player once they have their silver. They can say so themselves, here or in Discord.")}` : "Loot splits"}</h3>${seg}<button class="btn primary" data-click="lsNew()">New loot split</button></div>
    ${open.length ? (view.by === "player" ? byPlayerHTML() : open.map(splitHTML).join("")) : `<p class="nn9">${done.length ? "Everybody was paid." : "Write down what the loot of a fight brought and who was there. Everybody sees their part, and you see who was not paid yet."}</p>`}
    ${done.length && (view.by === "split" || !open.length) ? `<h4>Paid</h4>${some.map(splitHTML).join("")}${done.length > some.length ? `<button class="btn wide" data-click="lsAll()">Show all ${fmtInt(done.length)}</button>` : ""}` : ""}</section>`;
}

const splitText = (s) => [`${s.n}: ${fmt(s.t)} silver${s.g ? `, ${s.g}% for the guild` : ""}`, ...s.p.map((x) => `${x.w}: ${fmtInt(x.v)}${x.pd ? " (paid)" : ""}`)].join("\n");
const calledText = ({ ping, left }) => `${plural(ping, "player")} called in Discord${left ? `, ${fmtInt(left)} not connected there` : ""}.`;
const splitOf = (id) => all().find((s) => s.id === id);

register({
  lsNew() {
    Object.assign(view, { form: newForm(), log: false });
    hall.draw();
    $("#lsN")?.focus();
  },
  lsEdit(id) {
    const s = splitOf(id);
    if (!s) return;
    view.form = { id, n: s.n, t: String(s.t), g: String(s.g), no: s.no ?? "", p: s.p.map((x) => ({ w: x.w, s: String(x.s), r: x.r ? String(x.r) : "" })) };
    hall.draw();
  },
  lsClose: () => void splitsBack(),
  lsSet(key, value) {
    view.form[key] = value;
    paint();
  },
  lsPart(i, key, value) {
    view.form.p[i][key] = value;
    paint();
  },
  lsAdd() {
    const field = $("#lsW");
    addNames(field.value.split(/[,;\n]/));
    field.value = "";
    hall.draw();
    $("#lsW")?.focus();
  },
  lsOut(i) {
    view.form.p.splice(i, 1);
    hall.draw();
  },
  lsFight(id) {
    const f = albion.fights?.find((x) => String(x.id) === id);
    if (!f) return;
    addNames(f.ours.map((p) => p.name));
    document.activeElement?.blur();
    hall.draw();
  },
  lsLog() {
    view.log = !view.log;
    hall.draw();
    $("#lsL")?.focus();
  },
  lsRead: () => void readLog($("#lsL")?.value ?? ""),
  async lsSave() {
    const { form } = view;
    const did = await actSplit("save", { ...(form.id && { id: form.id }), n: form.n.trim(), no: form.no.trim(), t: parseSilver(form.t), g: Math.floor(+form.g) || 0, p: formParts(form) });
    if (!did || !ui.root) return;
    Object.assign(view, { form: null, log: false, by: "split", open: did.id ?? null });
    hall.draw();
    if (did.example) toast("<b>On the list.</b> In your own guild everybody who gets something is called in Discord now.", 7000);
    else toast(did.ping ? `<b>On the list.</b> ${calledText(did)}` : did.post ? "<b>On the list</b>, and in your Discord channel." : "<b>On the list.</b>", 6000);
  },
  lsOpen(id) {
    view.open = openId() === id ? null : id;
    hall.draw();
  },
  lsBy(by) {
    view.by = by;
    hall.draw();
  },
  lsAll() {
    view.all = true;
    hall.draw();
  },
  lsPay: (id, w, on) => void actSplit("pay", { id, ...(w && { w }), on }),
  lsMine: (id) => void actSplit("pay", { id, own: true, on: true }),
  lsSettle: (w, v, ids) => void actSplit("settle", { w, v, ids: ids.split(",").map(Number) }),
  async lsPost(id) {
    const did = await actSplit("post", { id });
    if (did && ui.root) toast(did.example ? "<b>In your own guild this goes into your Discord channel.</b>" : did.ping ? calledText(did) : "<b>Posted in your Discord channel.</b>", 6000);
  },
  lsCopy: (id, btn) => void copyTxt(splitText(splitOf(id)), btn),
  lsDrop(id) {
    const s = splitOf(id);
    if (s && confirm(`Delete "${s.n}"?${isPaid(s) ? "" : " Not everybody was paid yet."}`)) void actSplit("drop", { id });
  }
});
