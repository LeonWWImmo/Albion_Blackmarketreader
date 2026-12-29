// A test island: filled by the tool to try things out, with a big button in the middle of the map that
// says so and leads to the real one. Every test spot is marked (`demo`); one the player changes is theirs.
import { P, S, ui } from "../core/state.js";
import { register } from "./actions.js";
import { update } from "./app.js";
import { $, layer } from "./kit.js";
import { canConnect, readBehind } from "./live.js";
import { staged } from "./stage.js";

/** Whether the island on screen still has test spots. */
export const isDemo = () => !ui.visit && P[S.city].farm.some((p) => p?.demo);

/** Whether the player has anything of their own anywhere: test spots do not count. */
const started = () => Object.values(P).some((c) => [...c.farm, ...c.small].some((p) => p && !p.demo));
/** The arrow at "Connect game", on the map until something real stands on an island. */
export function renderPointer() {
  const host = $(".lw9");
  if (!host) return;
  const show = S.tab === "island" && !ui.visit && !S.sea && !staged() && canConnect() && !started();
  if (!show) return void $("#point9")?.remove();
  if ($("#point9")) return;
  layer("point9", "", host).innerHTML = `<button data-click="openReader()"><svg viewBox="0 0 78 84" aria-hidden="true"><path d="M5 78c34 0 60-22 65-70M50 24 70 6l5 26"/></svg><span><b>Start here</b>Connect the game and your real island appears</span></button>`;
}
/** Shows or hides the button, whenever the panel is drawn. */
export function renderDemo() {
  renderPointer();
  const view = $("#view-island");
  if (!view) return;
  const show = !S.sea && !S.cv && !S.sel && S.heat !== "stored" && isDemo();
  if (!show) return void $("#demo9")?.remove();
  const text = readBehind() ? "This is a demo. Your real island is being read" : "This is only a demo";
  if ($("#demo9 small")?.textContent === text) return;
  layer("demo9", "", view).innerHTML = `<button class="dm9" data-click="showReal()"><img src="/apple-touch-icon.png" alt=""><span><small>${text}</small><b>Show my real Albion island</b></span><span class="ms">arrow_forward</span></button>`;
}

register({
  keepDemo() {
    for (const p of P[S.city].farm) if (p) delete p.demo;
    update();
  }
});
