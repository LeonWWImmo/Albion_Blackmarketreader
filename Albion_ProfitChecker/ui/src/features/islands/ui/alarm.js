// The alarm on the open page: a card that stays until the player answers, a chime and a blinking tab
// title. It lists what is ready right now; what gets harvested leaves it.
import { islandTimers, rounds } from "../core/due.js";
import { esc, icon } from "../core/format.js";
import { q, register } from "./actions.js";
import { ui } from "../core/state.js";
import { $, layer } from "./kit.js";
import { startSpots } from "./spots.js";

/** Made-up fields for the test. */
const SAMPLE = [{ city: "Lymhurst", who: "", img: "T1_CARROT", what: ["9x Carrots", "3x Chicken pasture"], keys: "" }];
const BLINK_MS = 1200;

let sample = false;
let blink = 0;
let title = "";

const readyNow = () =>
  islandTimers(true).flatMap(({ ch, who, city, spots }) => {
    const { ready } = rounds(spots, Date.now());
    if (!ready.length) return [];
    return [{ ch, who, city, img: ready[0].img, what: ready.map((g) => (g.keys.length > 1 ? `${g.keys.length}x ${g.name}` : g.name)), keys: ready.flatMap((g) => g.keys).join() }];
  });

/** Two short rising notes, twice. Silent where the browser does not allow sound before a click. */
function chime() {
  try {
    const audio = new AudioContext();
    const note = (hz, at) => {
      const tone = audio.createOscillator();
      const gain = audio.createGain();
      tone.type = "triangle";
      tone.frequency.value = hz;
      gain.gain.setValueAtTime(0, at);
      gain.gain.linearRampToValueAtTime(0.28, at + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, at + 0.9);
      tone.connect(gain).connect(audio.destination);
      tone.start(at);
      tone.stop(at + 1);
    };
    const t = audio.currentTime + 0.05;
    [[659, 0], [880, 0.16], [1319, 0.32], [659, 1.1], [880, 1.26], [1319, 1.42]].forEach(([hz, at]) => note(hz, t + at));
    setTimeout(() => void audio.close(), 3500);
  } catch {
    // no sound here
  }
}

function draw() {
  // on somebody else's island the own timers are away: the card waits until the player is back
  if (ui.visit && !sample) return void ($("#alarm9") && ($("#alarm9").hidden = true));
  const list = sample ? SAMPLE : readyNow();
  if (!list.length) return alarmOff();
  const line = (x) =>
    `<div class="ln"><img src="${icon(x.img, 96)}" alt=""><span class="tx"><b>${esc(x.who ? `${x.city}, ${x.who}` : x.city)}</b><small>${esc(x.what.join(", "))}</small></span><button class="btn primary" data-click="${sample ? "alarmOff()" : `alarmDone(${+x.ch},${q(x.city)},'${x.keys}')`}">Harvested</button></div>`;
  const card = layer("alarm9", "float");
  card.hidden = false;
  card.innerHTML = `<div class="al9-h" role="alert"><b>${sample ? "This is how it looks" : "Time to harvest"}</b><button class="btn" data-click="alarmOff()">Later</button></div><div class="lst">${list.map(line).join("")}</div>`;
}

/** Shows the card; `sound`: with the chime. `test`: with made-up fields. */
export function ring(sound, test = false) {
  sample = test;
  draw();
  const el = $("#alarm9");
  if (!el) return;
  el.classList.remove("in");
  void el.offsetWidth; // drops in again
  el.classList.add("in");
  if (sound) chime();
  if (blink) return;
  title = document.title;
  let on = false;
  const turn = () => (document.title = (on = !on) ? "● Ready to harvest" : title);
  turn();
  blink = setInterval(turn, BLINK_MS);
}
/** The plan changed: what was harvested leaves the card. */
export const alarmSync = () => void ($("#alarm9") && !sample && draw());
export function alarmOff() {
  $("#alarm9")?.remove();
  sample = false;
  if (!blink) return;
  clearInterval(blink);
  blink = 0;
  document.title = title;
}

register({
  alarmOff,
  alarmDone(ch, city, keys) {
    startSpots(ch, city, keys);
    alarmSync();
  }
});
