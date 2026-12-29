// A question or a guide over the whole page (who the player is, connecting the game): no box, only the
// words, with the island slowly turning in the dark behind them.
import { ui } from "../core/state.js";
import { $, layer } from "./kit.js";

let onStage = () => {};
/** Calls back when a stage opened or closed. */
export function watchStage(fn) {
  onStage = fn;
}

/** Opens an empty stage and returns it. */
export function openStage(id, label) {
  const el = layer(id, "stg9");
  for (const [k, v] of [["role", "dialog"], ["aria-modal", "true"], ["aria-label", label]]) el.setAttribute(k, v);
  ui.view?.drift(true);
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
  if (!staged()) ui.view?.drift(false);
  onStage();
}
export const staged = () => !!$(".stg9:not(.off)");
