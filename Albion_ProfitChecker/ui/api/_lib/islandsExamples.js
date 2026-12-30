// Made-up players for the in-memory store of `npm run dev`: the ranking and the isles around one's
// own have somebody in them. Never used on the live site.
const farm = (k) => ({ type: k === "BURDOCK" || k === "COMFREY" || k === "MULLEIN" ? "herb" : "farm", k });
const house = (t, lab) => ({ type: "house", t, lab });
const pasture = (k) => ({ type: "pasture", k, mode: "prod" });

const PLAYERS = [
  ["Tharn", "Lymhurst", [house(8, "WARRIOR"), house(8, "MAGE"), house(7, "HUNTER"), farm("PUMPKIN"), farm("PUMPKIN"), farm("CORN"), pasture("SHEEP"), pasture("COW")]],
  ["Isolde", "Martlock", [house(7, "FIBER"), house(7, "ORE"), farm("POTATO"), farm("WHEAT"), farm("BURDOCK"), pasture("CHICKEN")]],
  ["Corvin", "Bridgewatch", [house(6, "HIDE"), farm("CORN"), farm("CORN"), farm("BEAN"), pasture("GOAT")]],
  ["Wulfric", "Thetford", [farm("CABBAGE"), farm("COMFREY"), farm("MULLEIN"), farm("CARROT")]]
];

const NOTED_DAYS = 45;
/** What a made-up player had `back` days ago: they grow at a different pace, so places change. */
const total = (i, back) => Math.round((PLAYERS.length - i) * 41_000_000 * (1 - back * (0.004 + 0.007 * ((i * 2) % 3))) + Math.sin(back / 2 + i) * 3_000_000);

/** The players, and how they stood on the last days. */
export async function addExamplePlayers(store, regions) {
  for (let back = NOTED_DAYS; back >= 0; back--) {
    await savePlayers(store, regions, back);
    await store.noteDays(new Date(Date.now() - back * 86_400_000).toISOString().slice(0, 10));
  }
}
async function savePlayers(store, regions, back) {
  const at = new Date(0).toISOString();
  for (const region of regions)
    for (const [i, [name, city, spots]] of PLAYERS.entries())
      await store.saveIsland({
        user_id: `example-${i}`,
        region,
        name,
        look: "public",
        data: { P: { [city]: { farm: spots, small: [] } }, LV: { [city]: 6 }, TIMERS: {}, ST: {}, s: {} },
        updated_at: at,
        value: total(i, back)
      }, Date.parse(at));
}
