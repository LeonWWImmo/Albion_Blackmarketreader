// The guild's island: joining one, who may do what, its houses. Chests and regears on it are in
// chests.js, chestView.js and regears.js.
import { chestGone } from "../../../../api/_lib/regears.js";
import { GUILD_CITIES, GUILD_PLOTS } from "../core/data.js";
import { signedIn } from "../core/api.js";
import { esc, fmt } from "../core/format.js";
import { canEdit, editGuild, guild, guildDo, loadGuild, lookGuild, setGuild } from "../core/guild.js";
import { exampleGuild } from "../core/guildExample.js";
import { LV, P, S, inGuild, openSpots, save, ui } from "../core/state.js";
import { q, register } from "./actions.js";
import { clearSel, redraw, selectSpot, update } from "./app.js";
import { chests8, fillChestPrices } from "./chests.js";
import { places } from "./chestView.js";
import { desk, readyIn } from "./guildDesk.js";
import { needs } from "./guildCraft.js";
import { splitsTab } from "./guildSplits.js";
import { channelHTML, drawerOpen, look } from "./guildChannel.js";
import { $, closeDr, closePop, copyTxt, link8, more, openDr, pop8, secI, spotHead, toast } from "./kit.js";
import { myOpen, myReady, sayWhere } from "./regearMine.js";
import { travel } from "./sea.js";
import { enterVisit, exitVisit, showVisit } from "./visit.js";

const plural = (n, one) => `${n} ${one}${n === 1 ? "" : "s"}`;
const HOUSE = { type: "house", t: 8, lab: null };

// ---- on the island

const LEVEL_MAX = GUILD_PLOTS.farm.length;
/** The level of the guild's island: as an officer set it, never below what its houses need. */
const levelOf = (doc) => {
  const last = doc.farm.findLastIndex(Boolean);
  return Math.max(doc.lv ?? LEVEL_MAX, 1 + GUILD_PLOTS.farm.findIndex((n) => n > last));
};
/** The guild's plan as an island one can stand on; its chests are the shared ones. */
const asIsland = () => ({ c: guild.info.city, lv: levelOf(guild.doc), farm: guild.doc.farm, small: [], st: guild.doc.st });

export function enterGuild() {
  enterVisit({ guild: true, n: guild.info.name, islands: [asIsland()], hall: [] });
  void fillChestPrices();
  void lookGuild().catch(() => {}); // what happened since the page opened
}
/** A newer shared plan came in: shows it when one stands on the island. */
export function refreshGuild() {
  if (!inGuild()) return;
  if (!guild.info) return exitVisit();
  ui.visit.d.islands = [asIsland()];
  showVisit(0);
  redraw();
}
/** From the guild's isle: over to it, or how to start one. */
export const goGuild = () => (guild.info ? void visit() : void openGuild());
/** A made-up guild island, to see what one is good for. */
function visitExample() {
  closeDr();
  const { city } = S;
  void travel("Example guild", () => {
    setGuild(exampleGuild(city));
    enterGuild();
  }, () => ui.view.ready());
}
/** Over to the guild's island, the map with its signs, then `then`. */
export const visit = (then) => travel(esc(guild.info.name), enterGuild, () => ui.view.ready()).then((went) => went && then?.());

/** The name on the sign of a guild house, null anywhere else. */
export function houseName(kind, i) {
  const p = inGuild() && kind === "farm" ? P[S.city].farm[i] : null;
  if (!p) return null;
  const ready = readyIn(`farm${i}`);
  return `<b>${esc(p.n || "House")}</b>${ready ? `<small>${ready} ready</small>` : ""}`;
}

/** What the island is for: regears and crafting, each with what is to do right now. */
function tilesHTML() {
  const { rg } = guild.doc;
  const lead = canEdit();
  const count = (st) => rg.filter((r) => r.st === st).length;
  const ready = myReady();
  const { rows, mine } = needs();
  const pieces = (list) => list.reduce((n, x) => n + x.n, 0);
  const tile = (n, title, sub, go, hot) => `<button class="${hot ? "hot" : ""}" data-click="${go}"><b class="num">${n}</b><span>${title}</span><small>${sub}</small></button>`;
  const own = myOpen().length;
  const regears = lead
    ? tile(count("asked"), "Regears to decide", [count("ok") && `${count("ok")} being put together`, count("open") && `${count("open")} ready`].filter(Boolean).join(", ") || "Nothing else open", "openGuildHall('regears')", count("asked"))
    : tile(own, own === 1 ? "Regear of yours" : "Regears of yours", ready.length ? `${ready.length} to pick up` : own ? "On the way" : "Nothing open", "openGuildHall('regears')", ready.length);
  const craft = tile(pieces(rows), "To craft and buy", mine.length ? `${pieces(mine)} of them yours` : rows.length ? "Take something" : "Nothing is missing", "openGuildHall('needs')", mine.length);
  const pick = ready.map((r) => `<div class="rd12"><span class="tx"><b>Your regear is ready</b><small>${esc(sayWhere(r))}</small></span><button class="btn primary" data-click="hallDo('take',${r.id},true)">I have it</button><button class="btn" data-click="rgGo(${r.id})">Show me the way</button></div>`).join("");
  const { n, sub } = splitsTab();
  const loot = tile(n, lead ? "Loot splits to pay" : "Loot splits for you", sub, "openGuildHall('splits')", desk().splits);
  const people = tile(guild.info.members.length, "Members", "Active, fights, regears", "openGuildHall('members')");
  return `<div class="ti12">${regears}${craft}${loot}${people}</div>${pick}<button class="btn wide" data-click="askRegear()">Ask for a regear</button>`;
}
export function guildHTML() {
  if (S.sel) return spotHTML(...S.sel);
  const list = places();
  const chests = list.reduce((n, h) => n + h.chests.length, 0);
  const free = openSpots(S.city) - (list.length - 1);
  const houses = list.map(
    (h) =>
      `<button class="ln" data-click="${h.key === "bank" ? "openBank()" : `selectSpot('farm',${h.i})`}"><span class="pl"><span class="ms">${h.key === "bank" ? "storefront" : "inventory_2"}</span></span><span class="tx"><b>${h.n}</b><small>${plural(h.chests.length, "chest")}</small></span><b class="num">${h.v ? fmt(h.v) : ""}</b></button>`
  );
  if (canEdit() && free > 0) houses.push('<button class="ln fr" data-click="addHouse()"><span class="pl"><span class="ms">add</span></span><span class="tx"><b>Add a house</b></span></button>');
  return `<div class="top8"><span class="city8">${esc(guild.info.name)}</span>${canEdit() ? `<button class="lv8" data-click="guildLevel(this)" data-pop>Level ${LV[S.city]}<span class="ms">expand_more</span></button>` : `<span class="lv8">Level ${LV[S.city]}</span>`}</div>
    ${tilesHTML()}
    <div class="pls">${link8("Bank and every item", fmt(list.reduce((a, h) => a + h.v, 0)), "openBank()")}${link8("All chests at a glance", chests, "openCv()")}${link8("Invites, roles and Discord", "", "openGuild()")}</div>${secI("Houses")}<div class="lst">${houses.join("")}</div>`;
}

function spotHTML(kind, i) {
  const p = kind === "farm" ? P[S.city].farm[i] : null;
  if (!p) return `${spotHead("Free spot", "Guild island")}${canEdit() && kind === "farm" ? `<button class="btn primary wide" data-click="buildHouse(${i})">Put a house here</button>` : '<div class="sub8">Nothing stands here.</div>'}`;
  const h = places().find((x) => x.i === i);
  const name = canEdit() ? `<div>${secI("Name")}<input class="inp" maxlength="24" aria-label="Name of the house" value="${esc(p.n || "")}" data-change="nameHouse(${i},this.value)" data-enter=""></div>` : "";
  return `${spotHead(h.n, plural(h.chests.length, "chest"))}<div class="big8"><b>${fmt(h.v)}</b><span>in this house</span></div>${name}${chests8(h.key)}${canEdit() ? `<button class="tl8 rm" data-click="cutHouse(${i})">Remove this house</button>` : ""}`;
}

/** Changes the shared plan's houses and shows them. */
function editHouses(change) {
  editGuild(change);
  refreshGuild();
}
function buildHouse(i) {
  editHouses((doc) => {
    while (doc.farm.length <= i) doc.farm.push(null);
    doc.farm[i] ??= { ...HOUSE, n: `House ${doc.farm.filter(Boolean).length + 1}` };
  });
  selectSpot("farm", i);
}
function cutHouse(i) {
  const h = places().find((x) => x.i === i);
  if (h.chests.length && !confirm(`Remove "${guild.doc.farm[i].n}" with ${plural(h.chests.length, "chest")}?`)) return;
  clearSel();
  editHouses((doc) => {
    doc.farm[i] = null;
    delete doc.st[h.key];
    chestGone(doc, h.key);
  });
}

// ---- the drawer: joining, members

const head = (title, sub) => `<div class="dr-h gld8"><div><div class="t">${title}</div><div class="s">${sub}</div></div><button class="x" data-click="closeDr()" title="Close"><span class="ms">close</span></button></div>`;
const ABOUT = "One island for the whole guild: shared chests, regears everybody finds, and a private Discord channel.";
const EXAMPLE = '<button class="btn wide" data-click="visitExample()">Look at an example</button>';

/** Opens the guild drawer; `code` comes from an invite link. */
export async function openGuild(code = "") {
  if (!signedIn()) return openDr(`${head("Guild island", ABOUT)}<a class="btn primary wide" href="/login?next=${encodeURIComponent(`/islands${code ? `?join=${code}` : ""}`)}">Sign in to start</a>${EXAMPLE}`);
  if (!guild.loaded) {
    openDr(`${head("Guild island", ABOUT)}<div class="sub8">Loading…</div>`);
    try {
      await loadGuild();
    } catch (error) {
      if (ui.root) openDr(`${head("Guild island", ABOUT)}<div class="sub8 wrn">${esc(error.message)}</div>`);
      return;
    }
    if (!$("#drawer.show .gld8")) return;
  }
  openDr(guild.info ? membersHTML() : joinHTML(code));
  if (guild.info && !guild.info.example) void look(); // made or deleted meanwhile
}

function joinHTML(code) {
  const name = `<div>${secI("Your name in game", "The others see it, and regears are prepared for it.")}<input class="inp" id="gMe" maxlength="24" autocomplete="off" value="${esc(S.shareName || "")}"></div>`;
  const join = `<div>${secI("Join with an invite")}<div class="alr"><input class="inp" id="gCode" maxlength="80" autocomplete="off" placeholder="Invite link or code" value="${esc(code)}"><button class="btn primary" data-click="joinGuild()">Join</button></div></div>`;
  const make = `<div class="stk8"><input class="inp" id="gName" maxlength="32" autocomplete="off" placeholder="Name of the guild"><select class="inp" id="gCity" aria-label="City of the island">${GUILD_CITIES.map((c) => `<option>${c}</option>`).join("")}</select><button class="btn ${code ? "" : "primary"} wide" data-click="makeGuild()">Set up the guild island</button></div>`;
  return `${head("Guild island", ABOUT)}${name}${join}<div>${secI("Or start one", "You are its leader and invite the others with a link.")}${make}</div>${EXAMPLE}<div class="sub8 wrn" id="gMsg" role="status"></div>`;
}

const ROLE = { leader: "Leader", officer: "Officer", member: "Member" };
function membersHTML() {
  const { name, city, role, members, code, example } = guild.info;
  const line = (m) => {
    const edit =
      role === "leader" && m.role !== "leader"
        ? `<span class="mb8"><button class="tl8" data-click="guildSet('role',${q(m.id)},'${m.role === "officer" ? "member" : "officer"}')">${m.role === "officer" ? "Make member" : "Make officer"}</button><button class="tl8 rm" data-click="guildKick(${q(m.id)},${q(m.name)})">Remove</button></span>`
        : "";
    return `<div class="ln ch8"><span class="tx"><b>${esc(m.name)}</b><small>${ROLE[m.role]}</small></span>${edit}</div>`;
  };
  const invite = canEdit() ? `<button class="btn wide" data-click="copyInvite(this)">Copy the invite link</button>${more("Invite link got around?", `<div class="sub8">A new link stops the old one from working. Who is in stays in.</div><button class="btn wide" data-click="guildSet('code')">Make a new link</button>`)}` : "";
  return `${head(esc(name), `Guild island in ${city}, ${plural(members.length, "member")}`)}
    ${inGuild() ? "" : '<button class="btn primary wide" data-click="visitGuild()">Visit the island</button>'}${code ? invite : ""}
    ${channelHTML()}
    <div>${secI("Members", "Leaders and officers change the chests and decide about regears. Members see their own regears, craft and buy what is missing and say when they have it.")}<div class="lst">${members.map(line).join("")}</div></div>
    ${example ? "" : `<button class="tl8 rm" data-click="leaveGuild()">${role === "leader" ? "Delete this guild island" : "Leave this guild island"}</button>`}`;
}

/** The Discord channel changed: the open drawer shows it, where the player was. */
export function redrawChannel() {
  if (!drawerOpen() || !guild.info) return;
  const top = $("#drawer").scrollTop;
  openDr(membersHTML());
  $("#drawer").scrollTop = top;
}

/** One request about the guild, then the drawer again; an error is shown in it. */
async function ask(action, data) {
  try {
    await guildDo(action, data);
  } catch (error) {
    const el = $("#gMsg");
    if (el) el.textContent = error.message;
    else toast(esc(error.message), 5000);
    return false;
  }
  if (!ui.root) return false;
  if (inGuild()) refreshGuild();
  else update();
  return true;
}
const field = (id) => $(`#${id}`).value.trim();
async function enter(action, data) {
  const me = field("gMe");
  if (!me) return void ($("#gMsg").textContent = "Enter your name in game first.");
  S.shareName ||= me;
  save();
  if (await ask(action, { me, ...data })) void openGuild();
}
/** The code in an invite link, or the code itself. */
const codeOf = (text) => /[?&]join=([\w-]+)/.exec(text)?.[1] ?? text;

register({
  openGuild: () => void openGuild(),
  guildLevel(btn) {
    const last = guild.doc.farm.findLastIndex(Boolean);
    pop8(btn, GUILD_PLOTS.farm.map((n, i) => `<button class="mi ${LV[S.city] === i + 1 ? "on" : ""}" ${n > last ? "" : 'disabled title="Your houses need more spots"'} data-click="guildLevelTo(${i + 1})"><span>Level ${i + 1}</span><em>${plural(n, "spot")}</em></button>`).join(""), 180);
  },
  guildLevelTo(lv) {
    closePop();
    clearSel();
    editHouses((doc) => {
      doc.lv = lv;
    });
  },
  visitExample,
  buildHouse,
  cutHouse,
  addHouse: () => {
    const farm = P[S.city].farm.slice(0, openSpots(S.city));
    buildHouse(farm.findIndex((p) => !p));
  },
  nameHouse(i, name) {
    editHouses((doc) => {
      if (doc.farm[i]) doc.farm[i].n = name.trim().slice(0, 24) || "House";
    });
  },
  makeGuild: () => void enter("create", { name: field("gName"), city: field("gCity") }),
  joinGuild: () => void enter("join", { code: codeOf(field("gCode")) }),
  visitGuild() {
    closeDr();
    void visit();
  },
  guildSet: async (action, user, role) => {
    if (await ask(action, { user, role })) void openGuild();
  },
  guildKick: async (user, name) => {
    if (confirm(`Remove ${name} from the guild island?`) && (await ask("kick", { user }))) void openGuild();
  },
  leaveGuild: async () => {
    const own = guild.info.role === "leader";
    if (!confirm(own ? "Delete the guild island with all its chests and regears, and its Discord channel, for everyone?" : "Leave this guild island?")) return;
    if (await ask(own ? "delete" : "leave")) closeDr();
  },
  copyInvite: (btn) => void copyTxt(`${location.origin}/islands?join=${guild.info.code}`, btn)
});
