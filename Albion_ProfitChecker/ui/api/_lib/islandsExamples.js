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

export async function addExamplePlayers(store, regions) {
  for (const region of regions)
    for (const [i, [name, city, spots]] of PLAYERS.entries())
      await store.saveIsland({
        user_id: `example-${i}`,
        region,
        name,
        look: "public",
        data: { P: { [city]: { farm: spots, small: [] } }, LV: { [city]: 6 }, TIMERS: {}, ST: {}, s: {} },
        updated_at: new Date().toISOString(),
        value: (PLAYERS.length - i) * 41_000_000
      });
}
