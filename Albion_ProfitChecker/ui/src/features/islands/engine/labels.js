// Signs and texts over the 3D view.
import { storedIn } from "../core/calc.js";
import { fmt } from "../core/format.js";
import { S, inGuild, ui } from "../core/state.js";
import { deskAt } from "../ui/guildDesk.js";
import { tasksLeft } from "../ui/today.js";
import { BURST, E, INN, PV, SP } from "./base.js";
import { phone } from "./camera.js";
import { POI_CLICK } from "./input.js";

export const place = (e, [x, y]) => {
  e.at = [x, y];
  e.style.transform = `translate(${x.toFixed(1)}px,${y.toFixed(1)}px) translate(-50%,-100%)`;
};

export const SIGN = {
  BANK_ISLAND: ["account_balance", "Bank", "Chests and silver"],
  FARMING_MERCHANT: ["storefront", "Seeds", "What the farming merchant sells"],
  BOARD: ["checklist", "To do", "What to do on your islands today"],
  HALL: ["swords", "Battle trophies", "The best kills on display"],
  RANK: ["leaderboard", "Ranking", "Who has the most stored"],
  GUILD: ["flag", "Guild", "The guild's island and its chests"],
  MATE: ["flag", "Island", "Another player's island"]
};

/** On the guild's island every place leads to a part of the guild's work; what waits there stands on its sign (guildDesk.js). */
const GUILD_SIGN = {
  GUILD_HALL: ["shield", "Regears", "Guild hall: who asked for gear, what is ready"],
  GUILD_MARKET: ["storefront", "Craft and buy", "Marketplace: what the guild is missing"],
  GUILD_HARBOUR: ["receipt_long", "Loot splits", "Harbour: who gets how much of the loot"],
  GUILD_ARENA: ["swords", "Members", "Training ground: who is active, who came to the fights"],
  BANK_ISLAND: ["account_balance", "Guild bank", "Every item in the guild's chests"]
};
export const signOf = (n) => (inGuild() && GUILD_SIGN[n]) || SIGN[n];

export const poiLive = (n) => !ui.visit || n === "HALL" || (inGuild() && !!GUILD_SIGN[n]);

/** How far a covered sign of the guild may move, the shortest way first. */
const ROOM = [0, 12, 24, -12, 36, -24, 48, 60, -36, 72];
const SIGN_Y = { BANK_ISLAND: 10, FARMING_MERCHANT: 12, BOARD: 12, HALL: 18, RANK: 9, GUILD: 30, MATE: 30, GUILD_HALL: 25, GUILD_MARKET: 9, GUILD_HARBOUR: 11, GUILD_ARENA: 9 };

export const SIGNS = new Map();

/** Where a point of the scene lies on the canvas, null outside of it and under the site's header. */
export function onScreen(v, W, Hh, edge = 1.1) {
  v.project(E.camera);
  const y = (-v.y * 0.5 + 0.5) * Hh;
  return v.z < 1 && Math.abs(v.x) < edge && Math.abs(v.y) < edge && y > E.head + 26 ? [(v.x * 0.5 + 0.5) * W, y, v.z] : null;
}

/** A text that rises from a spot. */
export function burst(o, text) {
  const e = mkLabel("pop", text);
  e.userData = { o, t0: performance.now() };
  BURST.push(e);
}

const name0 = (ch) => ch.userData.name ?? signOf(ch.userData.poi)[1];

/** The signs over bank, merchant and the rest. Names that would cover each other shrink to their icon. */
export function signsFrame(W, Hh, tick) {
  const off = !!INN.cur || !!E.heat || S.signs === false,
    L = [];
  for (const [ch, e] of SIGNS)
    if (ch.parent !== E.world) {
      e.remove();
      SIGNS.delete(ch);
    }
  for (const ch of E.world.children) {
    const { poi: n, name: own, k } = ch.userData;
    if (!n || !signOf(n)) continue;
    const bank = E.heat === "stored" && n === "BANK_ISLAND" && !INN.cur;
    const show = bank || (!off && poiLive(n));
    let e = SIGNS.get(ch);
    if (!e) {
      if (!show) continue;
      const [ic, name] = [signOf(n)[0], own ?? signOf(n)[1]];
      e = document.createElement("button");
      e.className = "l3 sg8";
      e.title = ch.userData.tip ?? name;
      e.innerHTML = `${ch.userData.face ?? `<span class="ms">${ic}</span>`}<b>${name}</b>`;
      e.onclick = () => POI_CLICK[n](k);
      E.labels.appendChild(e);
      SIGNS.set(ch, e);
    }
    const p = show && onScreen(PV.copy(ch.position).setY(ch.position.y + SIGN_Y[n]), W, Hh, 1.04);
    e.style.display = p ? "" : "none";
    if (!p) continue;
    if (tick && n === "BANK_ISLAND") {
      const text = bank ? `Bank ${fmt(storedIn(S.city)[0].v)}` : name0(ch);
      if (e.lastChild.textContent !== text) Object.assign(e.lastChild, { textContent: text }) && delete e.w8;
    }
    if (tick && (n === "BOARD" || n in GUILD_SIGN) && !bank) {
      const todo = n === "BOARD" ? tasksLeft() : deskAt(n);
      e.classList.toggle("on13", todo > 0 && n !== "BOARD");
      const text = `${signOf(n)[1]}${todo ? ` ${todo}` : ""}`;
      if (e.lastChild.textContent !== text) Object.assign(e.lastChild, { textContent: text }) && delete e.w8;
    }
    place(e, [p[0], p[1] - (e.up8 ?? 0)]);
    e.classList.toggle("hl", E.hotPoi?.poi === n && E.hotPoi.k === k);
    L.push({ e, x: p[0], y: p[1], z: p[2], whole: bank });
  }
  if (!tick) return;
  // the names of the guild's houses stay whole
  const put = [];
  const houses = Object.values(SP).filter((o) => o.lab.at && o.lab.classList.contains("ghl")).map(({ lab }) => ({ lab, x: lab.at[0], y: lab.at[1] + (lab.up8 ?? 0), w: 24 + lab.textContent.length * 7.2 }));
  // the nearest first: one behind it goes up until both can be read
  for (const h of houses.sort((a, b) => b.y - a.y)) {
    let up = 0;
    while (up < 60 && put.some((o) => Math.abs(o.x - h.x) < (o.w + h.w) / 2 && Math.abs(o.y - h.y + up) < 25)) up += 5;
    h.lab.up8 = up;
    put.push({ x: h.x, y: h.y - up, w: h.w });
  }
  const waits = (s) => s.e.classList.contains("on13");
  L.sort((a, b) => waits(b) - waits(a) || a.z - b.z);
  for (const s of L) {
    const w = (s.e.w8 ??= 40 + s.e.lastChild.textContent.length * 7.2),
      covered = (y) => put.some((o) => Math.abs(o.x - s.x) < (o.w + w) / 2 + 4 && Math.abs(o.y - y) < 34);
    // the guild's places keep their words: a covered one moves a little instead, up or down
    if (inGuild() && !phone()) {
      const up = ROOM.find((n) => !covered(s.y - n)) ?? 0;
      s.e.up8 = up;
      s.y -= up;
    } else s.e.up8 = 0;
    const mini = !s.whole && (phone() || covered(s.y));
    s.e.classList.toggle("mn", mini);
    put.push({ x: s.x, y: s.y, w: mini ? 32 : w });
  }
}

export function mkLabel(cls, html) {
  const e = document.createElement("div");
  e.className = "l3 " + cls;
  e.innerHTML = html;
  E.labels.appendChild(e);
  return e;
}

export function waveAt(o, now) {
  if (!E.wave) return 0;
  const q = (now - E.wave) / 1000 - (o.g.position.x + 160) / 160;
  return q > 0 && q < 1.6 ? Math.sin((q / 1.6) * Math.PI) : 0;
}
