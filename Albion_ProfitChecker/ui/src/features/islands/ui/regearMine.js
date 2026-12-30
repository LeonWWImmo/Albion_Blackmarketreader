// What a member sees of the regears: a button to ask for one, and how far their own are. Nothing of the others.
import { countOf, given, isLive, isThere, missingOf, placeOf } from "../../../../api/_lib/regears.js";
import { ago, esc, fmt } from "../core/format.js";
import { guild } from "../core/guild.js";
import { channelOf, isLinked } from "./guildChannel.js";
import { isMine, pieceHTML, price } from "./hallKit.js";

const STEPS = ["Asked", "Approved", "In the chest", "You have it"];
const stepOf = (r) => ({ asked: 0, ok: 1, open: 2, wrong: 1, taken: 3 })[r.st];
const lastOf = (r) => r.tk ?? r.ot ?? r.at;
const all = () => guild.doc.rg.filter(isMine);
export const myOpen = () => all().filter(isLive);
export const myReady = () => all().filter((r) => r.st === "open");

/** In a sentence what happens next. */
export function sayWhere(r) {
  if (r.st === "asked") return "An officer looks at it.";
  if (r.st === "ok") {
    const miss = missingOf(r).length;
    return miss ? `Approved. Your guild gets ${miss === given(r).length ? "the gear" : miss === 1 ? "the last piece" : `the last ${miss} pieces`} together.` : "Approved. Everything is there, an officer puts it in the chest.";
  }
  if (r.st === "wrong") return "Somebody else took it. Your officers know.";
  if (r.st === "open") {
    const at = placeOf(guild.doc, r);
    return at ? `It lies in ${at.house}, chest ${at.chest}.` : "It is ready. Ask an officer where.";
  }
  return r.st === "no" ? "Declined." : "You have it.";
}
const wordsHTML = (r) => {
  const text = r.st === "no" ? r.why : r.say;
  return text ? `<p class="wd12"><b>${esc(r.ab || "Your officer")}</b>${esc(text)}</p>` : r.st === "no" ? '<p class="wd12">No reason was given. Ask your officers.</p>' : "";
};
function cardHTML(r) {
  const at = stepOf(r);
  const pieces = given(r);
  const silver = pieces.reduce((n, p) => n + (p.v ?? price(p.k) * countOf(p)), 0);
  const act = r.st === "open"
    ? `<button class="btn primary" data-click="hallDo('take',${r.id},true)">I have it</button><button class="btn" data-click="guildRegear(${r.id})">Show me the way</button>`
    : r.st === "asked" ? `<button class="tl8 rm" data-click="hallDo('withdraw',${r.id})">Take it back</button>` : "";
  return `<article class="mi12 ${r.st}"><header><b>${esc(r.pl || r.r)}</b><small>${r.d ? `You died ${ago(r.d.t)}` : `Asked ${ago(r.at)}`}${silver ? `, ${fmt(silver)}` : ""}</small></header>
    <ol class="sp12" aria-label="How far it is">${STEPS.map((text, i) => `<li class="${i < at ? "done" : i === at ? "on" : ""}"${i === at ? ' aria-current="step"' : ""}>${text}</li>`).join("")}</ol>
    <p class="wh12">${esc(sayWhere(r))}</p>${r.gs ? `<p class="nn9">You get the set <b>${esc(r.r)}</b> instead of what you lost.</p>` : ""}${wordsHTML(r)}
    <div class="pc12">${pieces.map((p) => (r.st === "ok" && !isThere(p) ? `<span class="no">${pieceHTML(p)}</span>` : pieceHTML(p))).join("") || "<small>An officer picks the gear.</small>"}</div>${act ? `<footer>${act}</footer>` : ""}</article>`;
}
const overHTML = (r) => `<div class="ov12"><span class="pc12">${given(r).slice(0, 6).map((p) => pieceHTML(p, 80)).join("")}</span><span class="tx"><b>${esc(r.pl || r.r)}</b><small class="${r.st === "no" ? "wrn" : ""}">${r.st === "no" ? "Declined" : "Picked up"} ${ago(lastOf(r))}</small></span>${r.st === "taken" ? `<button class="tl8" data-click="hallDo('take',${r.id},false)">I do not have it</button>` : ""}${r.st === "no" ? wordsHTML(r) : ""}</div>`;

export function mineHTML() {
  const ready = myReady().length;
  const live = myOpen().sort((a, b) => (b.st === "open") - (a.st === "open") || b.at - a.at);
  const over = all().filter((r) => !isLive(r)).sort((a, b) => lastOf(b) - lastOf(a));
  const hint = channelOf() && isLinked() === false ? '<p class="nn9">You are not pinged yet when your regear is ready. <button class="tl8" data-click="closeGuildHall();openGuild()">Connect your Discord</button></p>' : "";
  return `<section class="my12"><div class="as12"><div><h3>${ready ? `Your regear${ready > 1 ? "s are" : " is"} ready` : live.length ? "Your regears" : "Lost your gear?"}</h3><p class="nn9">${ready ? "Take it out of the chest in the game, then say here that you have it." : "Pick your death from the killboard. Your officers decide, and you are told when the gear lies in the chest."}</p></div><button class="btn primary" data-click="askRegear()">Ask for a regear</button></div>${hint}
    ${live.map(cardHTML).join("")}${over.length ? `<h4>Before</h4>${over.map(overHTML).join("")}` : ""}</section>`;
}
