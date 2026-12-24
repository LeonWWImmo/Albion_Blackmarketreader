// The fixed parts of the Islands page; everything inside is filled by the modules next to it.
const seg = (id, data, action) => `<div class="seg" id="${id}">${data.map(([v, label]) => `<button data-v="${v}" data-click="${action}('${v}')">${label}</button>`).join("")}</div>`;
const search = (tab, what) => `<input class="search" type="search" placeholder="Search" aria-label="Search ${what}" data-input="tabFind('${tab}',this.value)">`;
const page = (tab, title, text, controls, body, bar = true) =>
  `<section class="view" id="view-${tab}"><div class="page">${bar ? '<div class="fbarhost"></div>' : ""}<div class="ph"><div><h1>${title}</h1><p>${text}</p></div><div class="ctl">${controls}</div></div>${body}</div></section>`;
const table = (id, className = "") => `<div class="box"><table id="${id}" class="${className}"></table></div>`;

export const SHELL = `
<div class="tb">
  <nav id="nav8"><button data-g="island" data-click="nav8('island')">Island</button><button data-g="profits" data-click="nav8('profits')">Profits</button><button data-g="prices" data-click="nav8('prices')">Prices</button></nav>
  <div id="sub8" hidden></div>
  <div class="sp"></div>
  <button class="lb9" id="liveBtn" data-click="openReader()"><i></i><span>Connect game</span></button>
  <button class="ib bell8" id="bellBtn" data-click="openRemind()" title="Reminders"><span class="ms">notifications</span></button>
  <button class="ib" data-click="openSettings(this)" data-pop title="Settings"><span class="ms">tune</span></button>
</div>
<div class="views">
  <section class="view" id="view-island">
    <div class="loader" id="loader"><div class="spin"></div><b>Building your island</b></div>
    <div class="float tools8"><button class="tx8 own" id="bBuild" data-click="buildMode()">Build</button><button class="tx8" id="bView" data-click="viewPop()">View</button><button class="tx8" id="bCv" data-click="toggleCv()">Chests</button><button class="tx8 own" id="bSea" data-click="openSea()">All islands</button><hr><button class="ib zm" data-click="zoom(1.35)" title="Zoom out"><span class="ms">remove</span></button><button class="ib zm" data-click="zoom(0.74)" title="Zoom in"><span class="ms">add</span></button><button class="ib zm" data-click="fitIsland()" title="Whole island"><span class="ms">fit_screen</span></button></div>
    <div class="float" id="view8"></div>
    <div class="float dock" id="dock"></div>
    <aside class="float ins"><div class="ins-b" id="ins"></div></aside>
  </section>
  ${page("crops", "Plants", "What one farm with 9 plants earns today.", search("crops", "plants") + seg("cropFilter", [["all", "All"], ["crop", "Crops"], ["herb", "Herbs"]], "setCropFilter"), table("cropTbl"))}
  ${page("animals", "Animals", "What one pasture with 9 animals earns today.", search("animals", "animals"), `${table("aniTbl")}<div class="card"><div class="feed" id="feed"></div></div>`)}
  ${page("mounts", "Mounts", "Raise them and sell them grown or saddled.", search("mounts", "mounts") + seg("moFilter", [["all", "All"], ["npc", "Horses &amp; oxen"], ["rare", "Rare"], ["faction", "Faction"]], "setMountFilter"), table("moTbl"))}
  ${page("laborers", "Journals", '<span id="labSub"></span>', search("laborers", "journals") + seg("labMode", [["ret", "Gives back"], ["fill", "Profit, fill yourself"], ["full", "Profit, buy full"]], "setLabMode"), table("labTbl", "heat"), false)}
  ${page("costs", "Island", "What it takes to buy and build an island.", seg("costMode", [["first", "First island"], ["std", "Other islands"], ["guild", "Guild island"]], "setCostMode"), '<div id="costBody"></div>', false)}
  ${page("prices", "Market", "Everything an island uses. Click for every city.", `<input class="search" type="search" placeholder="Search" aria-label="Search the market" data-input="findPrice(this.value)">${seg("pCat", [["all", "All"], ["seed", "Seeds"], ["crop", "Crops"], ["animal", "Animals"], ["mount", "Mounts"]], "setPriceCat")}`, table("pTbl"), false)}
</div>
<div class="scrim" id="scrim" data-click="closeDr()"></div>
<aside class="drawer" id="drawer"><div class="dr-b" id="drB"></div></aside>`;
