// Pointer, wheel and the small card under the pointer.
import * as T from "three";
import { plotValue, spotName, timerOf } from "../core/calc.js";
import { stationOf, unlockLevel } from "../core/data.js";
import { dur, fmt } from "../core/format.js";
import { canEdit } from "../core/guild.js";
import { P, S, inGuild, plotsBy, ui, unlocked } from "../core/state.js";
import { deselect, openMerchant, selectSpot } from "../ui/app.js";
import { openBank } from "../ui/bank.js";
import { roomChest } from "../ui/chests.js";
import { goGuild, houseName } from "../ui/guild.js";
import { openGuildHall } from "../ui/guildHall.js";
import { openHall } from "../ui/hall.js";
import { openRank } from "../ui/ranking.js";
import { goIsland, openSea } from "../ui/sea.js";
import { startTimer } from "../ui/spots.js";
import { openBoard } from "../ui/today.js";
import { visitIsland } from "../ui/visit.js";
import { CV, E, INN, PICK, POIPICK, PV, SEA, SP } from "./base.js";
import { DS } from "./camera.js";
import { wake } from "./index.js";
import { burst, poiLive, signOf } from "./labels.js";
import { seaPick } from "./sea.js";

export const POI_CLICK = {
  HALL: openHall,
  RANK: () => openRank(),
  GUILD: goGuild,
  MATE: (id) => void visitIsland(id),
  FARMING_MERCHANT: openMerchant,
  BANK_ISLAND: () => openBank(),
  BOARD: () => openBoard(),
  GUILD_HALL: () => openGuildHall("regears"),
  GUILD_MARKET: () => openGuildHall("needs"),
  GUILD_HARBOUR: () => openGuildHall("splits"),
  GUILD_ARENA: () => openGuildHall("members")
};

export const pickAt = (x, y, list = PICK) => {
  const r = E.canvas.getBoundingClientRect();
  if (x < r.left || y < r.top || x > r.right || y > r.bottom) return null;
  aim(x, y);
  return ray.intersectObjects(list, false)[0]?.object.userData ?? null;
};

export const ray = new T.Raycaster();

const NDC = new T.Vector2();

function cardHTML(u) {
  const card = (a, b) => `<b>${a}</b>${b ? `<span>${b}</span>` : ""}`;
  if (u.card) return u.card;
  if (u.poi) return card(u.name ?? signOf(u.poi)[1], u.tip ?? signOf(u.poi)[2]);
  const { kind, i } = u,
    p = P[S.city][kind][i];
  if (!unlocked(kind, i)) return card("Locked", `Opens at level ${unlockLevel(kind, i, plotsBy())}`);
  if (!p) return card("Free spot", inGuild() ? (canEdit() && kind === "farm" ? "Click to put a house here" : "") : ui.visit ? "" : kind === "small" ? "For a crafting station" : "Click to build");
  if (p.type === "station") return card(stationOf(p.k).n);
  const name = houseName(kind, i);
  if (name) return card(name.replace(/<[^>]+>/g, ""), "Click to look inside");
  const v = plotValue(S.city, kind, i),
    tm = timerOf(kind, i);
  if (v == null) return card(spotName(p), p.type === "house" ? "No laborers" : "");
  return card(
    spotName(p),
    `<i class="${v < 0 ? "neg" : "pos"}">${fmt(v, true)}</i> a day${tm ? ` · ${tm.left <= 0 ? "ready" : `ready in ${dur(tm.left)}`}` : ""}`
  );
}

/** Points, clicks and double clicks on the island (the sea map and the chest view have their own). */
export function bindInput(signal) {
  const opts = { signal },
    other = () => SEA.on || CV.on;
  let down = null;
  const at = (e) => {
    if (INN.cur) {
      const h = pickAt(e.clientX, e.clientY, INN.pick);
      if (h) return h;
    }
    const u = pickAt(e.clientX, e.clientY) ?? pickAt(e.clientX, e.clientY, POIPICK);
    return u?.poi && !poiLive(u.poi) ? null : u;
  };
  E.canvas.addEventListener(
    "pointerdown",
    (e) => {
      if (!other()) down = { x: e.clientX, y: e.clientY, moved: false };
    },
    opts
  );
  E.canvas.addEventListener(
    "pointermove",
    (e) => {
      if (other()) return;
      if (down && Math.hypot(e.clientX - down.x, e.clientY - down.y) > 5) down.moved = true;
      if (down?.moved || e.pointerType === "touch") return showCard(null);
      const u = at(e),
        chest = INN.cur && u && "chest" in u;
      INN.hover = chest ? u.chest : -1;
      INN.hadd = !!chest && u.chest === -1;
      E.hotPoi = u?.poi ? u : null;
      E.hover = u?.kind && !INN.cur ? SP[u.kind + u.i] : null;
      E.canvas.style.cursor = u ? "pointer" : "";
      showCard(INN.cur ? null : u, e);
    },
    opts
  );
  E.canvas.addEventListener(
    "pointerleave",
    () => {
      E.hover = E.hotPoi = null;
      INN.hover = -1;
      INN.hadd = false;
      showCard(null);
    },
    opts
  );
  addEventListener(
    "pointerup",
    (e) => {
      const d = down;
      down = null;
      if (!d || d.moved || e.target !== E.canvas || other()) return;
      const u = at(e);
      if (!u) return deselect();
      if ("chest" in u) return roomChest(INN.cur.kind, INN.cur.i, u.chest);
      if (INN.cur && u.kind === INN.cur.kind && u.i === INN.cur.i) return;
      if (u.poi) return POI_CLICK[u.poi](u.k);
      if (unlocked(u.kind, u.i)) selectSpot(u.kind, u.i);
    },
    opts
  );
  E.canvas.addEventListener(
    "dblclick",
    (e) => {
      if (INN.cur || other() || ui.visit) return;
      const u = pickAt(e.clientX, e.clientY);
      if (u?.kind !== "farm" || !unlocked("farm", u.i) || !P[S.city].farm[u.i]) return;
      const tm = timerOf("farm", u.i);
      burst(SP[`farm${u.i}`], tm?.left <= 0 ? fmt(plotValue(S.city, "farm", u.i), true) : "Timer started");
      startTimer("farm", u.i);
      showCard(u, e);
    },
    opts
  );
}

/** Zooming in on a house ends in the same view as clicking it, zooming far out opens the sea map. */
export function bindWheel(signal) {
  let rest = 0; // the wheel rests until the camera is there
  const take = (e) => {
    e.preventDefault();
    e.stopPropagation();
  };
  E.canvas.parentElement.addEventListener(
    "wheel",
    (e) => {
      if (e.target !== E.canvas) return;
      wake();
      if (performance.now() < rest) return take(e);
      const far = E.camera.position.distanceTo(E.controls.target);
      if (CV.on) return;
      if (SEA.on) {
        const c = e.deltaY < 0 && far < SEA.d * 0.42 && seaPick(e.clientX, e.clientY);
        if (c) {
          take(e);
          goIsland(c);
        }
        return;
      }
      if (e.deltaY > 0) {
        if (!INN.cur && !ui.visit && far > Math.min(860, E.fitDist * 1.45)) {
          take(e);
          void openSea();
        }
        return;
      }
      if (INN.cur || E.heat || far / DS() > 120) return;
      aim(e.clientX, e.clientY);
      let best = null,
        bd = 7;
      for (const o of Object.values(SP)) {
        if (!o.g.userData.house) continue;
        const q = ray.ray.distanceToPoint(PV.copy(o.g.position).setY(o.g.position.y + 4));
        if (q < bd) {
          bd = q;
          best = o;
        }
      }
      if (best) {
        take(e);
        rest = performance.now() + 1300;
        selectSpot(best.kind, best.i);
      }
    },
    { capture: true, passive: false, signal }
  );
}

/** Points the ray at a place on the page. */
export function aim(x, y) {
  const r = E.canvas.getBoundingClientRect();
  ray.setFromCamera(NDC.set(((x - r.left) / r.width) * 2 - 1, 1 - ((y - r.top) / r.height) * 2), E.camera);
}

export function showCard(u, e) {
  if (!u) {
    E.card.style.display = "none";
    return;
  }
  E.card.innerHTML = cardHTML(u);
  E.card.style.display = "block";
  const r = E.card.getBoundingClientRect();
  E.card.style.left = Math.min(innerWidth - r.width - 10, e.clientX + 16) + "px";
  E.card.style.top = Math.min(innerHeight - r.height - 10, e.clientY + 16) + "px";
}
