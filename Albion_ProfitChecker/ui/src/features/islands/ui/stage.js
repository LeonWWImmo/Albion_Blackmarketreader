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
export const staged = () => !!$(".stg9:not(.off)");
