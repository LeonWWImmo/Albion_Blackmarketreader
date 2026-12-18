// The game servers the site covers: the one place that lists them. The site (src/, through
// regions.d.ts), the API, the data scripts and the Discord bot all read this list, so a server is
// added here and nowhere else decides which servers exist.
//
//   id          what the code, the URLs (?region=) and the database store
//   name/short  "Europe" / "EU" for labels
//   flag/color  Discord embeds and badges
//   aodp        Albion Online Data Project host: https://<aodp>.albion-online-data.com
//   gameinfo    Albion's killboard API
//   resetHour   the hour (UTC) the game day starts there: daily events, festivities, daily posts
//   offered     shown to players (site texts, bot choices, "try the other server"). Data jobs run
//               for every region; a new server is collected first and offered once its data is
//               checked (Asia: data jobs since 2026-12-18, offered after the owner's OK)
export const REGIONS = Object.freeze([
  Object.freeze({ id: "eu", name: "Europe", short: "EU", flag: "🇪🇺", color: 0x3b82f6, aodp: "europe", gameinfo: "https://gameinfo-ams.albiononline.com/api/gameinfo", resetHour: 10, offered: true }),
  Object.freeze({ id: "us", name: "America", short: "US", flag: "🇺🇸", color: 0xef4444, aodp: "west", gameinfo: "https://gameinfo.albiononline.com/api/gameinfo", resetHour: 10, offered: true }),
  Object.freeze({ id: "asia", name: "Asia", short: "ASIA", flag: "🌏", color: 0x22c55e, aodp: "east", gameinfo: "https://gameinfo-sgp.albiononline.com/api/gameinfo", resetHour: 23, offered: false })
]);

/** ["eu", "us", "asia"] */
export const REGION_IDS = Object.freeze(REGIONS.map((r) => r.id));

/** The regions players see: ["eu", "us"] until Asia is offered. */
export const OFFERED_IDS = Object.freeze(REGIONS.filter((r) => r.offered).map((r) => r.id));

export const isRegionId = (value) => typeof value === "string" && REGION_IDS.includes(value);

/** The region with this id, or undefined. */
export const regionById = (id) => REGIONS.find((r) => r.id === id);

/** https://east.albion-online-data.com/api/v2/stats for "asia" */
export const aodpBase = (id) => `https://${regionById(id).aodp}.albion-online-data.com/api/v2/stats`;
