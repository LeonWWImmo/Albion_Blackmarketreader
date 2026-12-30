// The fixed parts of the Islands page; everything inside is filled by the modules next to it.
const seg = (id, data, action) => `<div class="seg" id="${id}">${data.map(([v, label]) => `<button data-v="${v}" data-click="${action}('${v}')">${label}</button>`).join("")}</div>`;
const search = (tab, what) => `<input class="search" type="search" placeholder="Search" aria-label="Search ${what}" data-input="tabFind('${tab}',this.value)">`;
const page = (tab, title, text, controls, body, bar = true) =>
  `<section class="view" id="view-${tab}"><div class="page">${bar ? '<div class="fbarhost"></div>' : ""}<div class="ph"><div><h1>${title}</h1><p>${text}</p></div><div class="ctl">${controls}</div></div>${body}</div></section>`;
const table = (id, className = "") => `<div class="box"><table id="${id}" class="${className}"></table></div>`;

/** The tabs, as [tab, name, icon]; "" is a gap. The icons are 24px lines, like the side rail's. */
export const TABS = [
  ["island", "Island", '<path d="M3 18.5c2-1.6 4-1.6 6 0s4 1.6 6 0 4-1.6 6 0"/><path d="M5 14.5c1.5-2.4 4-3.7 7-3.7s5.5 1.3 7 3.7"/><path d="M12 10.8V4m0 .5c2.2-1.3 4.3-.8 5.3 1M12 4.5c-2.2-1.3-4.3-.8-5.3 1"/>'],
  "",
  ["crops", "Plants", '<path d="M12 20.5V11"/><path d="M12 13c0-4 2.5-6.5 8-6.5 0 4.5-2.8 7-8 6.5z"/><path d="M12 10.5C12 7 9.7 4.5 4.5 4.5c0 4 2.5 6.5 7.5 6z"/>'],
  ["animals", "Animals", '<ellipse cx="12" cy="16" rx="4.3" ry="3.6"/><circle cx="5.7" cy="11.5" r="1.7"/><circle cx="9.5" cy="7" r="1.8"/><circle cx="14.5" cy="7" r="1.8"/><circle cx="18.3" cy="11.5" r="1.7"/>'],
  ["mounts", "Mounts", '<path d="M8 4.5C5.5 6.5 4.5 9.5 4.5 12.5c0 3 1 5.5 2.5 7h2.8c-1.3-1.8-2-4-2-6.5a4.2 4.2 0 0 1 8.4 0c0 2.5-.7 4.7-2 6.5H17c1.5-1.5 2.5-4 2.5-7 0-3-1-6-3.5-8"/>'],
  ["laborers", "Journals", '<path d="M6.5 3.5h11a1 1 0 0 1 1 1v15a1 1 0 0 1-1 1h-11a2 2 0 0 1-2-2v-13a2 2 0 0 1 2-2z"/><path d="M4.5 18a2 2 0 0 1 2-1.8h12M9 8h6"/>'],
  "",
  ["prices", "Market", '<path d="M5 10.5V19a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-8.5M4 9l1.5-5h13L20 9a2.6 2.6 0 0 1-5.3 0 2.7 2.7 0 0 1-5.4 0A2.6 2.6 0 0 1 4 9z"/>'],
  ["costs", "Buildings", '<path d="M4 11 12 4.5 20 11M6 9.5V20h12V9.5"/><path d="M10 20v-5.5h4V20"/>']
];
const tabs = TABS.map((t) => (t ? `<button data-v="${t[0]}" data-click="openTab('${t[0]}')"><svg viewBox="0 0 24 24" aria-hidden="true">${t[2]}</svg><span>${t[1]}</span></button>` : "<hr>")).join("");

/** On the guild's island: its work instead of what grows. */
const GUILD_TABS = [["regears", "Regears", "shield"], ["needs", "Craft and buy", "storefront"], ["splits", "Loot splits", "receipt_long"], ["members", "Members", "swords"]]
  .map(([tab, name, ic]) => `<button data-click="openGuildHall('${tab}')"><span class="material-symbols-outlined" aria-hidden="true">${ic}</span><span>${name}</span></button>`);
const GUILD_BAR = `${tabs.slice(0, tabs.indexOf("<hr>") + 4)}${GUILD_TABS.join("")}<hr><button data-click="openBank()"><span class="material-symbols-outlined" aria-hidden="true">account_balance</span><span>Bank</span></button>`;
export const tabsOf = (guild) => (guild ? GUILD_BAR : tabs);

/** What the tool puts into the site's header: its tabs, the game connection, reminders, settings. */
export const BAR = `<nav class="isl-tabs" id="tabs9" aria-label="Islands">${tabs}</nav>
<div class="isl-acts">
  <span class="lw9"><button class="lb9" id="liveBtn" data-click="openReader()"><i></i><span>Connect game</span></button></span>
  <button class="ib9" id="bellBtn" data-click="openRemind()" title="Reminders"><span class="material-symbols-outlined">notifications</span></button>
  <button class="ib9" data-click="openSettings(this)" data-pop title="Settings"><span class="material-symbols-outlined">tune</span></button>
</div>`;

export const SHELL = `
<div class="views">
  <section class="view" id="view-island">
    <div class="loader" id="loader"><div class="spin"></div><b>Building your island</b></div>
    <div class="float tools8">${seg("mapView", [["normal", "Normal"], ["chests", "Chests"], ["silver", "Silver"]], "setMapView")}<button class="ib" id="bView" data-click="viewPop()" title="Map settings"><span class="ms">tune</span></button></div>
    <div class="float" id="view8"></div>
    <aside class="float ins"><div class="ins-b" id="ins"></div></aside>
  </section>
  ${page("crops", "Plants", "What one farm with 9 plants earns today.", search("crops", "plants") + seg("cropFilter", [["all", "All"], ["crop", "Crops"], ["herb", "Herbs"]], "setCropFilter"), table("cropTbl"))}
  ${page("animals", "Animals", "What one pasture with 9 animals earns today.", search("animals", "animals"), `${table("aniTbl")}<div class="card"><div class="feed" id="feed"></div></div>`)}
  ${page("mounts", "Mounts", "Raise them and sell them grown or saddled.", search("mounts", "mounts") + seg("moFilter", [["all", "All"], ["npc", "Horses &amp; oxen"], ["rare", "Rare"], ["faction", "Faction"]], "setMountFilter"), table("moTbl"))}
  ${page("laborers", "Journals", '<span id="labSub"></span>', search("laborers", "journals") + seg("labMode", [["fill", "Profit, fill yourself"], ["full", "Profit, buy full"]], "setLabMode"), table("labTbl", "heat"), false)}
  ${page("costs", "Buildings", "What it takes to buy and build an island.", seg("costMode", [["first", "First island"], ["std", "Other islands"], ["guild", "Guild island"]], "setCostMode"), '<div id="costBody"></div>', false)}
  ${page("prices", "Market", "Everything an island uses. Click for every city.", `<input class="search" type="search" placeholder="Search" aria-label="Search the market" data-input="findPrice(this.value)">${seg("pCat", [["all", "All"], ["seed", "Seeds"], ["crop", "Crops"], ["animal", "Animals"], ["mount", "Mounts"]], "setPriceCat")}`, table("pTbl"), false)}
</div>
<div class="scrim" id="scrim" data-click="closeDr()"></div>
<aside class="drawer" id="drawer"><div class="dr-b" id="drB"></div></aside>`;
