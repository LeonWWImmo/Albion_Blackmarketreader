// A test island: filled by the tool to try things out, with a big button in the middle of the map that
// says so and leads to the real one. Every test spot is marked (`demo`); one the player changes is theirs.
import { P, S, ui } from "../core/state.js";
import { register } from "./actions.js";
import { update } from "./app.js";
import { $, layer } from "./kit.js";

/** Whether the island on screen still has test spots. */
export const isDemo = () => !ui.visit && P[S.city].farm.some((p) => p?.demo);

/** Shows or hides the button, whenever the panel is drawn. */
export function renderDemo() {
  const view = $("#view-island");
  if (!view) return;
  const show = !S.sea && !S.cv && !S.sel && S.heat !== "stored" && isDemo();
  if (!show) return void $("#demo9")?.remove();
  if ($("#demo9")) return;
  layer("demo9", "", view).innerHTML = `<button class="dm9" data-click="openReader()"><img src="/apple-touch-icon.png" alt=""><span><small>This is only a demo</small><b>Show my real Albion island</b></span><span class="ms">arrow_forward</span></button>`;
}

register({
  keepDemo() {
    for (const p of P[S.city].farm) if (p) delete p.demo;
    update();
  }
});
