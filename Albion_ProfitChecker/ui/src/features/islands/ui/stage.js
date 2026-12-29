// A question or a guide over the whole page (who the player is, connecting the game): no box, only the
// words, with the island slowly turning in the dark behind them.
import { ui } from "../core/state.js";
import { $, layer } from "./kit.js";

let onStage = () => {};
/** Calls back when a stage opened or closed. */
export function watchStage(fn) {
  onStage = fn;
}

/** Where the keyboard was before, to go back there. */
let before = null;
/** Opens an empty stage and returns it. `full`: a page of its own, the island is not seen behind it and rests. */
export function openStage(id, label, { full = false } = {}) {
  const el = layer(id, full ? "stg9 full" : "stg9");
  before = document.activeElement;
  for (const [k, v] of [["role", "dialog"], ["aria-modal", "true"], ["aria-label", label]]) el.setAttribute(k, v);
  el.tabIndex = -1;
  el.focus({ preventScroll: true });
  if (full) ui.covered = true;
  else ui.view?.drift(true);
  onStage();
  return el;
}
/** Fades it out; the island turns back. */
export function closeStage(id) {
  const el = $(`#${id}`);
  if (!el) return;
  el.removeAttribute("id"); // gone for everybody who asks, while it fades
  el.classList.add("off");
  el.inert = true;
  setTimeout(() => el.remove(), 320);
  if (!$(".stg9.full:not(.off)")) ui.covered = false;
  if (!staged()) ui.view?.drift(false);
  ui.view?.wake();
  if (before?.isConnected) before.focus({ preventScroll: true });
  before = null;
  onStage();
}
/** One picture of a room and its own light: the flames alone, laid over it so that they flicker. `phone`: there is an upright one for phones. */
function stillHTML(name, phone) {
  const at = (n, type) => `/picture/islands/${n}.${type}`;
  const upright = phone ? ["avif", "webp"].map((t) => `<source media="(max-width: 900px)" type="image/${t}" srcset="${at(`${name}-phone`, t)}">`).join("") : "";
  const fire = phone ? `<source media="(max-width: 900px)" srcset="${at(`${name}-phone-fire`, "webp")}">` : "";
  return `<div class="im9" data-still="${name}"><picture>${upright}<source type="image/avif" srcset="${at(name, "avif")}"><img src="${at(name, "webp")}" alt=""></picture><picture class="fi9">${fire}<img src="${at(`${name}-fire`, "webp")}" alt=""></picture></div>`;
}
/** Fills a page: a room (a rendered picture, public/picture/islands/) and on it what `draw` writes into .wd9. */
export function furnish(el, name, phone = false) {
  el.innerHTML = `<div class="room9" aria-hidden="true">${stillHTML(name, phone)}</div><div class="wd9"></div>`;
}
/** Another picture of the same room: it fades in over the one there once it is loaded. */
export function changeStill(el, name) {
  const room = el.querySelector(".room9");
  if (!room || room.lastElementChild.dataset.still === name) return;
  room.insertAdjacentHTML("beforeend", stillHTML(name, false));
  const next = room.lastElementChild;
  next.classList.add("nw9");
  const img = next.querySelector("img");
  const show = () => {
    next.classList.remove("nw9");
    setTimeout(() => [...room.children].forEach((x) => x !== room.lastElementChild && x.remove()), 1300);
  };
  if (img.complete) requestAnimationFrame(show);
  else img.onload = show;
}
export const staged = () => !!$(".stg9:not(.off)");
