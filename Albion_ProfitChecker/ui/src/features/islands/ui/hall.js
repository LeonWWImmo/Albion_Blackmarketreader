// Battle trophies: kills from Albion's killboard, kill trophies from a loot log, own screenshots.
// They hang on the island; visitors see the kills and trophies, screenshots stay in this browser.
import { api } from "../core/api.js";
import { esc, fmt, fmtInt, icon } from "../core/format.js";
import { S, inGuild, is3dOn, save, saveKey, ui } from "../core/state.js";
import { q, register } from "./actions.js";
import { redrawIns } from "./app.js";
import { $, closeDr, layer, later, openDr, row, secI, toast } from "./kit.js";

/** ex: { id, kind: "kill" | "loot" | "shot", at, ... } */
const hall = () => (ui.visit ? ui.visit.d.hall : (S.hall ?? []));
const sorted = () => [...hall()].sort((a, b) => b.at - a.at);
export const HALL_MAX = 24;

const PLACE = { OPENWORLD: "Open world", MISTS: "Mists", HELL: "Hellgate" };
function trophyName(id) {
  const [, place, size] = /KILLTROPHY_([A-Z]+)_([A-Z]+)/.exec(id) ?? [];
  return place ? `${PLACE[place] ?? place} kill trophy, ${size.toLowerCase()}` : "Kill trophy";
}
const day = (ex, opts = { day: "numeric", month: "short", year: "numeric" }) => new Date(ex.at).toLocaleDateString("en-GB", opts);
const title = (ex) => (ex.kind === "kill" ? ex.victim.n : ex.kind === "loot" ? trophyName(ex.trophy) : ex.title);

// ---- pictures

const shotKey = (id) => `${saveKey(ui.region)}-img-${id}`;
const drawn = new Map();
/** The picture of a trophy: the screenshot, or a card drawn once. */
function picture(ex) {
  if (ex.kind === "shot") return localStorage.getItem(shotKey(ex.id)) ?? card(ex);
  if (!drawn.has(ex.id)) drawn.set(ex.id, card(ex));
  return drawn.get(ex.id);
}
function card(ex) {
  const c = document.createElement("canvas");
  c.width = 640;
  c.height = 430;
  const g = c.getContext("2d");
  const text = (str, x, y, font, color, align = "left") => {
    g.font = `${font} Inter, system-ui`;
    g.fillStyle = color;
    g.textAlign = align;
    g.fillText(str, x, y);
  };
  g.fillStyle = "#1f1f22";
  g.fillRect(0, 0, 640, 430);
  g.font = "300px 'Material Symbols Outlined'";
  g.fillStyle = "rgba(255,255,255,.06)";
  g.textAlign = "center";
  g.fillText(ex.kind === "loot" ? "trophy" : "swords", 470, 360);
  text({ kill: "Kill", loot: "Kill trophy", shot: "Picture" }[ex.kind], 36, 61, "500 24px", "#a3a3aa");
  text(day(ex), 604, 61, "500 22px", "rgba(255,255,255,.6)", "right");
  text(String(ex.victim?.n ?? ex.title).slice(0, 18), 36, 160, "600 54px", "#fff");
  if (ex.victim?.g) text(`[${ex.victim.g}]`.slice(0, 30), 36, 200, "500 26px", "rgba(255,255,255,.7)");
  if (ex.kind === "kill") {
    text(`slain by ${ex.killer.n}`, 36, 250, "500 24px", "rgba(255,255,255,.8)");
    text(`IP ${fmtInt(ex.victim.ip)}`, 36, 310, "600 26px", "rgba(255,255,255,.75)");
    text(`${fmt(ex.fame)} fame`, 36, 370, "600 56px", "#fff");
  } else if (ex.kind === "loot") text(trophyName(ex.trophy), 36, 370, "600 34px", "#fff");
  return c.toDataURL("image/jpeg", 0.85);
}

/** What hangs on the island in the 3D view, null where there is no wall for it (the guild's). */
export const hallList = () => (inGuild() ? null : sorted().map((ex) => ({ id: ex.id, kind: ex.kind, img: picture(ex) })));

// ---- the list and one trophy

export function openHall(focus) {
  const list = sorted();
  const own = !ui.visit;
  const cards = list.map((ex) => `<button data-click="openEx(${q(ex.id)})" id="ex-${esc(ex.id)}"><img src="${picture(ex)}" alt=""><b>${esc(title(ex))}</b><small>${ex.kind === "kill" ? `${fmt(ex.fame)} fame` : day(ex)}</small></button>`);
  const ways = [
    ["kill", "Killboard link", "Loaded from Albion's killboard"],
    ["log", "Loot log", "Finds the kill trophies in it"],
    ["shot", "Screenshot", "Drop, pick or paste"]
  ].map(([k, t, s]) => `<button class="tg8" data-click="openAdd('${k}')"><span><b>${t}</b><small>${s}</small></span><span class="ms">chevron_right</span></button>`);
  openDr(`<div class="dr-h"><div><div class="t">Battle trophies</div><div class="s">${list.length ? `${list.length} on display` : own ? "Visitors see them on your island." : "Nothing on display yet."}</div></div><button class="x" data-click="closeDr()" title="Close"><span class="ms">close</span></button></div>
  ${list.length ? `<div class="ha8">${cards.join("")}</div>` : ""}${own ? `<div>${secI("Add one")}<div class="set8">${ways.join("")}</div></div>` : ""}`);
  if (typeof focus === "string") document.getElementById(`ex-${focus}`)?.scrollIntoView({ block: "center" });
}

const popup = (id, html) => {
  const el = layer(id, "exv");
  el.innerHTML = `<div class="exv-bg" data-click="closeBox('${id}')"></div>${html}`;
  void el.offsetWidth; // fades in from nothing
  el.classList.add("show");
};
const closeBox = (id) => $(`#${id}`)?.classList.remove("show");
const boxHead = (id, text) => `<div class="exv-h"><b>${text}</b><button class="x" data-click="closeBox('${id}')" title="Close"><span class="ms">close</span></button></div>`;

function openEx(id) {
  const ex = hall().find((x) => x.id === id);
  if (!ex) return;
  const who = (p) => `<b>${esc(p.n)}</b><span>${p.g ? `[${esc(p.g)}] ` : ""}IP ${fmtInt(p.ip)}</span>`;
  const when = new Date(ex.at).toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short" });
  const body = {
    kill: () => `<div class="vs"><div class="side k"><small>Killer</small>${who(ex.killer)}</div><span class="ms">swords</span><div class="side v"><small>Victim</small>${who(ex.victim)}</div></div>
      <div class="exv-fame"><b>${fmtInt(ex.fame)}</b><small>kill fame, ${when}</small></div>
      ${ex.gear.length ? `<div class="sec"><span>What they wore</span><span>${ex.worth ? fmt(ex.worth) : ""}</span></div><div class="slots">${ex.gear.map((i) => `<div class="slot"><img src="${icon(esc(i), 96)}" alt="" loading="lazy"></div>`).join("")}</div>` : ""}
      <a class="link" href="https://albiononline.com/killboard/kill/${+ex.eid}" target="_blank" rel="noopener">Open on the killboard</a>`,
    loot: () => `<div class="exv-tro"><img src="${icon(esc(ex.trophy), 160)}" alt=""><div><b>${trophyName(ex.trophy)}</b><small>dropped by ${esc(ex.victim.n)}${ex.victim.g ? ` [${esc(ex.victim.g)}]` : ""}, picked up by ${esc(ex.by)}</small><small>${when}, read from a loot log</small></div></div>`,
    shot: () => `<img class="exv-shot" src="${picture(ex)}" alt="">${ex.cap ? `<p class="exv-cap">${esc(ex.cap)}</p>` : ""}<div class="sub8">Only in this browser. Visitors do not see it.</div>`
  }[ex.kind]();
  const down = ui.visit ? "" : `<button class="tl8 rm" data-click="cutEx(${q(id)})">Take down</button>`;
  popup("exv", `<div class="exv-c ${ex.kind}">${boxHead("exv", esc(title(ex)))}${body}${down}</div>`);
}
function cutEx(id) {
  if (!confirm("Take this trophy down?")) return;
  S.hall = S.hall.filter((x) => x.id !== id);
  localStorage.removeItem(shotKey(id));
  save();
  closeBox("exv");
  openHall();
  ui.view?.sync();
}

// ---- adding one

const add = { tab: "kill", kill: "", img: "", title: "", cap: "", found: [], msg: "" };
const clearAdd = () => Object.assign(add, { kill: "", img: "", title: "", cap: "", found: [], msg: "" });

function openAdd(tab = add.tab) {
  if (tab !== add.tab) add.msg = "";
  add.tab = tab;
  const msg = add.msg ? `<div class="add-msg" role="status">${add.msg}</div>` : "";
  const body = {
    kill: () => `<p>Paste the link of a kill from the Albion killboard, or its number.</p><div class="alr"><input class="inp" id="kbIn" aria-label="Kill" placeholder="https://albiononline.com/killboard/kill/…" value="${esc(add.kill)}" data-enter="addKill()"><button class="btn primary" data-click="addKill()">Load</button></div>${msg}`,
    log: () => `<p>Paste the file of a loot logger, one line per item. We pick out the kill trophies.</p><textarea class="login" id="lgIn" aria-label="Loot log" placeholder="timestamp_utc;looted_by__alliance;looted_by__guild;looted_by__name;item_id;item_name;quantity;looted_from__alliance;looted_from__guild;looted_from__name"></textarea><button class="btn primary wide" data-click="readLog()">Find trophies</button>${msg}
      <div class="list">${add.found.map((x, j) => row(x.trophy, trophyName(x.trophy), `from ${esc(x.victim.n)}`, `<button class="btn" data-click="putLoot(${j})">Display</button>`, "")).join("")}</div>`,
    shot: () => `<label class="drop ${add.img ? "has" : ""}" id="dropZ"><input type="file" accept="image/*" data-change="takeShot(this.files)" hidden>${add.img ? `<img src="${add.img}" alt="">` : '<b>Drop a screenshot here</b><small>or click to pick one, or paste it (Ctrl+V)</small>'}</label>${msg}
      <input class="inp" maxlength="40" aria-label="Title" placeholder="Title, like 3v1 in the Mists" value="${esc(add.title)}" data-input="shotText('title',this.value)"><input class="inp" maxlength="140" aria-label="About it" placeholder="A line about it (optional)" value="${esc(add.cap)}" data-input="shotText('cap',this.value)">
      <button class="btn primary wide" ${add.img ? "" : "disabled"} data-click="putShot()">Put it on display</button><div class="sub8">Screenshots stay in this browser. Visitors do not see them.</div>`
  }[tab]();
  popup("hallAdd", `<div class="exv-c add">${boxHead("hallAdd", "Add a battle trophy")}<div class="seg fill">${[["kill", "Killboard"], ["log", "Loot log"], ["shot", "Screenshot"]].map(([k, l]) => `<button class="${tab === k ? "on" : ""}" data-click="openAdd('${k}')">${l}</button>`).join("")}</div>${body}</div>`);
}

function put(ex) {
  S.hall = [...(S.hall ?? []).filter((x) => x.id !== ex.id), ex].slice(-HALL_MAX);
  save();
  closeBox("hallAdd");
  closeDr();
  redrawIns();
  if (is3dOn()) {
    ui.view.sync();
    ui.view.hallUnveil(ex.id);
  }
  later(() => toast(`<b>On display:</b> ${esc(title(ex))}`), 1200);
}

async function addKill() {
  add.kill = $("#kbIn").value.trim();
  const id = /(\d{5,})\/?(?:\?.*)?$/.exec(add.kill)?.[1];
  add.msg = id ? "Loading…" : "That does not look like a kill link. It ends with a number, like …/killboard/kill/123456789.";
  openAdd();
  if (!id) return;
  try {
    const { kill } = await api.kill(ui.region, id);
    clearAdd();
    if (ui.root) put({ ...kill, id: `k${kill.eid}`, kind: "kill" });
  } catch (error) {
    add.msg = esc(error.message);
    if ($("#hallAdd.show")) openAdd();
  }
}

/** The kill trophies in a loot logger's file. */
function parseLootLog(text) {
  return text.split(/\r?\n/).flatMap((line) => {
    const c = line.split(";").map((x) => x.trim());
    if (c.length < 10 || !/^[\w@]*KILLTROPHY[\w@]*$/i.test(c[4])) return [];
    const at = Date.parse(c[0]) || Date.now();
    return [{ id: `l${at}-${c[4]}-${c[9]}`.slice(0, 80), kind: "loot", at, trophy: c[4].toUpperCase(), by: c[3].slice(0, 24), victim: { n: c[9].slice(0, 24) || "?", g: c[8].slice(0, 32) } }];
  });
}
function readLog() {
  const all = parseLootLog($("#lgIn").value);
  add.found = all.filter((x) => !S.hall?.some((y) => y.id === x.id));
  add.msg = all.length ? `${all.length} kill troph${all.length === 1 ? "y" : "ies"} found` : "No kill trophies in this log.";
  openAdd();
}

const SHOT_MAX = 1280;
/** Takes a picture, made smaller so it fits in the browser's storage. */
export async function takeShot(files) {
  const file = [...(files ?? [])].find((f) => f.type.startsWith("image/"));
  if (!file) return;
  try {
    const img = await createImageBitmap(file);
    const k = Math.min(1, SHOT_MAX / Math.max(img.width, img.height));
    const c = document.createElement("canvas");
    c.width = Math.round(img.width * k);
    c.height = Math.round(img.height * k);
    c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
    img.close();
    add.img = c.toDataURL("image/jpeg", 0.78);
    add.msg = "";
  } catch {
    add.msg = "This picture could not be read.";
  }
  if (ui.root) openAdd("shot");
}
function putShot() {
  const id = `s${Date.now().toString(36)}`;
  try {
    localStorage.setItem(shotKey(id), add.img);
  } catch {
    add.msg = "This browser has no room left for pictures. Take an old one down first.";
    return openAdd();
  }
  const ex = { id, kind: "shot", at: Date.now(), title: add.title.trim() || "Screenshot", cap: add.cap.trim() };
  clearAdd();
  put(ex);
}

/** Pasting and dropping pictures while the form is open. */
export function bindHall(signal) {
  const open = () => $("#hallAdd.show") && add.tab === "shot";
  document.addEventListener("paste", (e) => open() && void takeShot(e.clipboardData?.files), { signal });
  for (const type of ["dragover", "drop"])
    ui.root.addEventListener(
      type,
      (e) => {
        if (!e.target.closest("#dropZ")) return;
        e.preventDefault();
        if (type === "drop") void takeShot(e.dataTransfer.files);
      },
      { signal }
    );
}

register({
  openHall: () => openHall(),
  openEx,
  cutEx,
  closeBox,
  openAdd,
  addKill: () => void addKill(),
  readLog,
  putLoot: (j) => {
    const [ex] = add.found.splice(j, 1);
    put(ex);
  },
  takeShot: (files) => void takeShot(files),
  putShot,
  shotText(k, v) {
    add[k] = v;
  }
});
