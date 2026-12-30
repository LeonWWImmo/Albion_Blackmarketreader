// Signs and texts over the 3D view.
import { storedIn } from "../core/calc.js";
import { fmt } from "../core/format.js";
import { S, ui } from "../core/state.js";
import { tasksLeft } from "../ui/today.js";
import { BURST, E, INN, PV } from "./base.js";
import { phone } from "./camera.js";
import { POI_CLICK } from "./input.js";

export const place = (e, [x, y]) => {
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

export const poiLive = (n) => !ui.visit || n === "HALL";

const SIGN_Y = { BANK_ISLAND: 10, FARMING_MERCHANT: 12, BOARD: 12, HALL: 18, RANK: 9, GUILD: 24, MATE: 14 };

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

const name0 = (ch) => ch.userData.name ?? SIGN[ch.userData.poi][1];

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
    if (!SIGN[n]) continue;
    const bank = E.heat === "stored" && n === "BANK_ISLAND" && !INN.cur;
    const show = bank || (!off && poiLive(n));
    let e = SIGNS.get(ch);
    if (!e) {
      if (!show) continue;
      const [ic, name] = [SIGN[n][0], own ?? SIGN[n][1]];
      e = document.createElement("button");
      e.className = "l3 sg8";
      e.title = ch.userData.tip ?? name;
      e.innerHTML = `<span class="ms">${ic}</span><b>${name}</b>`;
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
    if (tick && n === "BOARD" && !ui.visit) {
      const todo = tasksLeft();
      const text = `To do${todo ? ` ${todo}` : ""}`;
      if (e.lastChild.textContent !== text) Object.assign(e.lastChild, { textContent: text }) && delete e.w8;
    }
    place(e, p);
    e.classList.toggle("hl", E.hotPoi?.poi === n && E.hotPoi.k === k);
    L.push({ e, x: p[0], y: p[1], z: p[2], whole: bank });
  }
  if (!tick) return;
  const put = [];
  L.sort((a, b) => a.z - b.z);
  for (const s of L) {
    const w = (s.e.w8 ??= 40 + s.e.lastChild.textContent.length * 7.2),
      mini = !s.whole && (phone() || put.some((o) => Math.abs(o.x - s.x) < (o.w + w) / 2 + 4 && Math.abs(o.y - s.y) < 34));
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
