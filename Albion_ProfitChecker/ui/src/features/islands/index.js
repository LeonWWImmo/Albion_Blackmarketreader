// The Islands page without React: fills the root element, loads plan, prices and the 3D view, and
// takes everything down again. IslandsPage.tsx is the frame around it.
import { setToken } from "./core/api.js";
import { ago, esc } from "./core/format.js";
import { guild, resetGuild, sendGuild, watchGuild } from "./core/guild.js";
import { loadPrices } from "./core/items.js";
import { S, ST, flushSave, loadPlan, setPlan, ui } from "./core/state.js";
import { pushNow, resync, startSync, stopSync, watchSync } from "./core/sync.js";
import { resetTrophies } from "./core/trophies.js";
import { listen, register } from "./ui/actions.js";
import { bindApp, firstDraw, islandReady, redraw } from "./ui/app.js";
import { fillChestPrices } from "./ui/chests.js";
import { renderPointer } from "./ui/demo.js";
import { resetChannel, watchChannel } from "./ui/guildChannel.js";
import { toGuild } from "./ui/chestView.js";
import { openGuild, redrawChannel, refreshGuild, visit as sailToGuild } from "./ui/guild.js";
import { openGuildHall } from "./ui/guildHall.js";
import { resetHall, startHall } from "./ui/hall.js";
import { loadIsles, resetIsles } from "./ui/isles.js";
import { $, layer, stopTimers, toast } from "./ui/kit.js";
import { settleReader, startReader, stopReader } from "./ui/live.js";
import { resetRank } from "./ui/ranking.js";
import { noteDay, resetBank } from "./ui/bank.js";
import { flushRemind, openRemind, resetRemind, startRemind } from "./ui/remind.js";
import { openAskRegear } from "./ui/regearAsk.js";
import { rgGo } from "./ui/regears.js";
import { BAR, SHELL } from "./ui/shell.js";
import { staged, watchStage } from "./ui/stage.js";
import { exitVisit, visitIsland } from "./ui/visit.js";
import { applyWho, askWho, resetWho } from "./ui/who.js";

const warn = (error) => console.warn("Islands:", error);

/** The 3D view comes in its own file, after the rest of the page is there. */
async function start3d(signal) {
  try {
    const { mountIsland } = await import("./engine/index.js");
    if (signal.aborted) return;
    ui.view = mountIsland(ui.root.querySelector("#view-island"));
    ui.view?.setHeat(S.heat);
    if (staged()) ui.view?.drift(true);
  } catch (error) {
    warn(error);
  }
  if (signal.aborted || ui.view) return;
  islandReady();
  toast("<b>No 3D view here.</b> Your browser does not support it. Everything else works.", 9000);
}

/** Today's prices; without them the page still opens and says so. */
async function startPrices(region, signal) {
  try {
    await loadPrices(region);
    if (signal.aborted) return;
    redraw();
    if (Object.keys(ST[S.city] ?? {}).length) void fillChestPrices();
  } catch (error) {
    warn(error);
    if (!signal.aborted) toast("Prices could not be loaded. Reload the page to try again.", 9000);
  }
}

/** Both the account's plan and this browser's were changed: the player says which one stays. Nothing is saved to the
    account before that, so the question stays on screen. */
let choice = null;
function askWhich({ at, pick }) {
  const before = choice?.done;
  return new Promise((answered) => {
    choice = {
      pick,
      done() {
        before?.();
        answered();
      }
    };
    layer("which8", "").innerHTML = `<div class="card8" role="alertdialog" aria-labelledby="whT"><b id="whT">Two island plans</b><p>This browser and your account have different ones. Which one do you want to keep?</p>
    <div class="set8"><button class="tg8" data-click="keepPlan('account')"><span><b>The one from my account</b><small>Saved ${esc(ago(at))}</small></span><span class="ms">chevron_right</span></button>
    <button class="tg8" data-click="keepPlan('browser')"><span><b>The one in this browser</b><small>Replaces the one in your account</small></span><span class="ms">chevron_right</span></button></div></div>`;
    $("#which8 button").focus();
  });
}
function answerWhich(side) {
  if (!choice) return;
  const { pick, done } = choice;
  choice = null;
  if (side) pick(side);
  $("#which8")?.remove();
  done();
}
register({ keepPlan: answerWhich });

const LINKS = ["reminders", "visit", "join", "guild", "regear"];
/** What the address asks for: the reminders, an island to visit, a guild invite, the guild island's drawer or its hall, a regear to pick up. */
function followLink(params) {
  const [visit, join, regear] = ["visit", "join", "regear"].map((k) => params.get(k));
  if (params.has("reminders")) return openRemind();
  if (visit) return void visitIsland(visit);
  const page = { hall: () => openGuildHall(), needs: () => openGuildHall("needs"), splits: () => openGuildHall("splits"), members: () => openGuildHall("members"), ask: openAskRegear }[params.get("guild")];
  if (page && guild.info) return void sailToGuild(page);
  if (join || params.has("guild")) return void openGuild(join ?? "");
  if (!regear) return;
  if (guild.info) toGuild(() => rgGo(+regear));
  else {
    toast("This regear lies on a guild island. Join it with the invite link of your guild first.", 9000);
    void openGuild();
  }
}

/** A click on a message while the page is open: what the message is about. */
function openMessage({ show, url } = {}) {
  if (!url) return show === "reminders" && openRemind();
  const to = new URL(url, location.origin);
  const server = to.searchParams.get("server");
  if (server && server !== ui.region) location.href = to.href;
  else followLink(to.searchParams);
}

/** Opens the page in `root` for one server; `bar` is its place in the site's header, `pickRegion` changes the server. */
export function openIslands(root, bar, region, pickRegion) {
  const end = new AbortController();
  const { signal } = end;
  const params = new URLSearchParams(location.search);
  Object.assign(ui, { root, bar, pickRegion });
  root.innerHTML = SHELL;
  bar.innerHTML = BAR;
  loadPlan(region);
  listen(root, signal);
  listen(bar, signal);
  bindApp(signal);
  watchGuild(refreshGuild, (message) => {
    toast(esc(message), 9000);
    refreshGuild();
  });
  watchStage(renderPointer);
  watchChannel(redrawChannel);
  firstDraw();
  void start3d(signal);
  void startPrices(region, signal);
  addEventListener("pagehide", leave, { signal });
  // a click on a message while this page is open (public/sw.js)
  navigator.serviceWorker?.addEventListener("message", (e) => openMessage(e.data), { signal });

  function leave() {
    settleReader();
    flushSave();
    void sendGuild();
    flushRemind();
    pushNow().catch(warn);
  }
  /** Brings the browser's plan and the account's together, with a question when both were changed. */
  async function meet(sync) {
    try {
      const result = await sync;
      if (signal.aborted) return;
      if (result.pick) await askWhich(result);
      else answerWhich();
      redraw();
    } catch (error) {
      warn(error);
    }
  }
  watchSync(() => void meet(resync(exitVisit)));
  let known = false;
  return {
    /** Who is signed in: { id, token() } or null; called once it is known, and when it changes. */
    async setUser(user) {
      const first = !known;
      known = true;
      setToken(() => user?.token() ?? null);
      stopSync();
      resetRemind();
      resetTrophies();
      resetChannel();
      if (user) await meet(startSync(user.id, exitVisit));
      else if (!first) {
        answerWhich();
        exitVisit();
        resetGuild();
        resetRank();
        redraw();
      }
      if (signal.aborted) return;
      startRemind();
      noteDay();
      const hall = startHall();
      void loadIsles();
      if (first) {
        followLink(params);
        startReader();
      }
      await hall;
      if (signal.aborted) return;
      await applyWho();
      if (first && !signal.aborted && !LINKS.some((k) => params.has(k))) askWho();
    },
    close() {
      leave();
      end.abort();
      delete document.body.dataset.city;
      stopReader();
      resetRemind();
      resetTrophies();
      resetHall();
      resetBank();
      resetWho();
      stopTimers();
      stopSync();
      resetGuild();
      resetChannel();
      resetRank();
      resetIsles();
      ui.view?.dispose();
      Object.assign(ui, { view: null, visit: null, busy: false, covered: false, trial: false, root: null, bar: null });
      setPlan(null);
      choice = null;
      root.innerHTML = "";
      root.className = "";
      bar.innerHTML = "";
    }
  };
}
