import { createHash } from "node:crypto";
import { readFileSync, readdirSync } from "node:fs";
import { beforeEach, describe, expect, it, vi } from "vitest";

const kept = new Map<string, string>();
vi.stubGlobal("localStorage", {
  getItem: (k: string) => kept.get(k) ?? null,
  setItem: (k: string, v: string) => void kept.set(k, String(v)),
  removeItem: (k: string) => void kept.delete(k)
});

const load = (path: string): Promise<any> => import(/* @vite-ignore */ path);
const { parseAction, q, register } = await load("./ui/actions.js");
const state = await load("./core/state.js");
const market = await load("./core/market.js");
const calc = await load("./core/calc.js");
const places = await load("./core/places.js");
const { avatarItem, ringLook } = await load("./core/avatar.js");
const { findInBank, fitsItem } = await load("./core/bankSearch.js");
const { noteGuildLog, MOVES_MAX } = await load("./core/guildStats.js");
const ledger = await load("./core/ledger.js");
const sync = await load("./core/sync.js");
const { setToken } = await load("./core/api.js");
await load("./index.js"); // registers every action

const PRICES = { T1_CARROT: [[100, 0], [90, 0]], T1_FARM_CARROT_SEED: [[0], [0]] };

beforeEach(() => {
  kept.clear();
  state.loadPlan("eu");
});

describe("the bank's page", () => {
  const x = (id: string, n: number, p: number) => ({ id, n, p, key: id, raw: id });
  it("sorts items into kinds, the most valuable first", () => {
    const items = [x("T8_2H_CLAYMORE@2", 1, 900), x("T8_RUNE", 10, 5), x("T5_JOURNAL_MAGE_FULL", 2, 40), x("T1_CARROT", 9, 1), x("T7_FARM_HORSE_BABY", 1, 30), x("T6_MEAL_STEW", 1, 20), x("T8_HEAD_CLOTH_SET2@1", 1, 100), x("T4_PLANKS", 1, 1)];
    expect(places.kindsOf(items).map((k: any) => [k.k, k.v])).toEqual([["gear", 1000], ["journals", 80], ["mats", 51], ["farming", 30], ["food", 20], ["other", 9]]);
  });
  it("finds the city that pays the most and leaves out a price far above the others", () => {
    market.setPrices({ T4_A: [[100, 150, 9000], []], T4_B: [[10], []] }, ["Lymhurst", "Martlock", "Thetford"]);
    const [first, second] = market.cityRows("T4_A").map(([city]: [string]) => city);
    expect(places.itemCity("T4_A")).toEqual([[second, 150], [first, 100]]);
  });
  it("understands an amount however it is typed", async () => {
    const { silverOf } = await load("./ui/bank.js");
    expect(["5m", "1.5M", "2,5 m", "750k", "1b", "12,345,678", "12.345.678", "12'000", "", "abc", "-5"].map(silverOf)).toEqual([5e6, 1.5e6, 2.5e6, 750e3, 1e9, 12345678, 12345678, 12000, 0, 0, 0]);
  });
});

describe("the player's money", () => {
  const DAY = 86_400_000;
  const NOW = Date.UTC(2026, 11, 29, 12);
  it("one value a day, a day without a look keeps the one before", () => {
    state.S.worth = [{ d: "2026-12-25", s: 5, i: 1 }, { d: "2026-12-28", s: 7, i: 2 }];
    expect(ledger.worthDays(3, NOW).map((d: any) => [d.d, d.v])).toEqual([["2026-12-27", 6], ["2026-12-28", 9], ["2026-12-29", 9]]);
    expect(ledger.worthDays(30, NOW)).toHaveLength(5);
  });
  it("silver counts as the game says it, else as typed in", () => {
    state.ST.Lymhurst = { bank: { chests: [], silver: 400 } };
    expect(ledger.wealth().silver).toBe(400);
    state.chars()[0].money = { silver: 9000, gold: 1, at: NOW };
    expect(ledger.wealth().silver).toBe(9000);
    expect(calc.storedIn("Lymhurst")[0].silver).toBe(0);
  });
  it("puts what moves back and forth together", () => {
    state.S.moves = [];
    const at = { c: "Lymhurst", h: "bank", b: "Bank" };
    ledger.noteMove("silver", 500, {}, NOW - DAY);
    ledger.noteMove("Rune|0", 5, at, NOW);
    ledger.noteMove("Rune|0", -5, at, NOW + 60_000);
    ledger.noteMove("silver", -200, {}, NOW);
    ledger.noteMove("silver", -100, {}, NOW + 60_000);
    expect(ledger.movesOf(() => true).map((m: any) => m.n)).toEqual([-300, 500]);
    ledger.noteMove("silver", 7, {}, NOW - 5 * DAY);
    expect(state.S.moves.at(-1).n).toBe(7);
    expect(places.parseChestLog('"12/29/2026 10:00:00","Me","Rune","0","1","3"\n"29.12.2026","Me","Rune","0","1","3"').map((r: any) => r.at)).toEqual([Date.UTC(2026, 11, 29, 10), 0]);
    expect(ledger.difference({ a: 1, b: 2 }, { b: 5, c: 1 })).toEqual({ a: -1, b: 3, c: 1 });
  });
});

describe("a number day by day", () => {
  const days = [[25, 100], [27, 130], [30, 90]].map(([d, v]) => ({ d: `2026-12-${d}`, v }));
  it("says how much it changed, as far as the days reach back", async () => {
    const { since } = await load("./ui/curve.js");
    expect([1, 3, 5, 7].map((n) => since(days, n))).toEqual([-40, -40, -10, null]);
    expect(since(days.slice(0, 1), 1)).toBeNull();
  });
  it("has round lines, whole ones for places", async () => {
    const { ticks } = await load("./ui/curve.js");
    expect(ticks(41e6, 58e6)).toEqual([40e6, 50e6, 60e6]);
    expect(ticks(3, 4, true)).toEqual([3, 4]);
    expect(ticks(5, 5, true).every(Number.isInteger)).toBe(true);
  });
  it("puts the first place on top and keeps names from becoming code", async () => {
    const { curveHTML } = await load("./ui/curve.js");
    const top = (html: string) => [...html.matchAll(/<span style="top:([\d.]+)%">#(\d+)/g)].map((m) => [+m[2], +m[1]]).sort((a, b) => a[1] - b[1]);
    const html = curveHTML("x", [{ d: "2026-12-29", v: 9 }, { d: "2026-12-30", v: 2, note: "<i>" }], { what: '"><script>', places: true });
    expect(top(html)[0][0]).toBeLessThan(top(html).slice(-1)[0][0]);
    expect(html).not.toMatch(/<script>|<i>/);
  });
});

describe("the ranking", () => {
  it("puts everybody into a league", async () => {
    const { leagueOf } = await load("./ui/ranking.js");
    expect([0, 5e6, 24e6, 25e6, 100e6, 9e9].map((v) => leagueOf(v).k)).toEqual(["iron", "bronze", "bronze", "silver", "gold", "legendary"]);
  });
});

describe("the chests to open", () => {
  it("are the new and the old ones, not those just read", () => {
    const now = Date.now();
    const chest = (g: string, at?: number) => ({ n: g, items: {}, g, at });
    expect(places.chestState(chest("1,1"))).toBe("new");
    expect(places.chestState(chest("1,2", now - 6 * 86_400_000))).toBe("old");
    expect(places.chestState(chest("1,3", now - 3_600_000))).toBe("");
    const list = ["farm0", "bank", "farm1"].map((key, i) => ({ key, i, n: key, chests: [{ state: i === 1 ? "" : "new" }] }));
    expect(places.openRoute(list, "Lymhurst").map((r: any) => r.h.key).sort()).toEqual(["farm0", "farm1"]);
  });
});

describe("the ranking of the best kills", () => {
  it("holds the player's own kills at once, as they are now", async () => {
    const { withOwn } = await load("./core/trophies.js");
    const NOW = Date.UTC(2026, 11, 29);
    const kill = (eid: number, n: string, fame: number, days = 0) => ({ eid, fame, at: NOW - days * 864e5, killer: { n } });
    const rows = [{ ...kill(1, "Me", 50), isle: "abc" }, kill(2, "Venn", 40)];
    const mine = { fighter: { name: "Me" }, kills: [kill(3, "Me", 60, 9), kill(1, "Me", 50), kill(4, "Me", 30), kill(5, "Me", 20), kill(6, "Me", 10)] };
    const ids = (list: any[]) => list.map((k) => k.eid);
    expect(ids(withOwn(rows, mine, "week", NOW))).toEqual([1, 2, 4, 5]);
    expect(ids(withOwn(rows, mine, "all", NOW))).toEqual([3, 1, 2, 4]);
    expect(withOwn(rows, mine, "all", NOW)[0].isle).toBe("abc");
    expect(withOwn(rows, { fighter: null, kills: [] }, "all", NOW)).toBe(rows);
  });
});

describe("the two sets of a kill", () => {
  it("come from the killboard's slots, for an old kill from what the items are", async () => {
    const { setOf } = await load("./core/trophies.js");
    const kill = { killer: { n: "a", w: "T8_2H_BOW" }, victim: { n: "b", set: { MainHand: "T7_MAIN_SWORD" } }, gear: ["T8_HEAD_PLATE_SET1", "T8_BAG"] };
    expect(setOf(kill, "killer")).toEqual({ MainHand: "T8_2H_BOW" });
    expect(setOf(kill, "victim")).toEqual({ MainHand: "T7_MAIN_SWORD" });
    expect(setOf({ ...kill, victim: { n: "b" } }, "victim")).toEqual({ Head: "T8_HEAD_PLATE_SET1", Bag: "T8_BAG" });
  });
});

describe("the Windows program", () => {
  it("is the one version.json is signed for", () => {
    const at = (name: string) => readFileSync(new URL(`../../../public/download/${name}`, import.meta.url));
    expect(createHash("sha256").update(at("blackmarketreader.exe")).digest("hex")).toBe(JSON.parse(at("version.json").toString()).sha256);
  });
});

describe("actions in the page's HTML", () => {
  it("only name functions that are registered", () => {
    const files = readdirSync(new URL("./ui/", import.meta.url)).filter((f) => f.endsWith(".js"));
    const used = new Map<string, string>();
    for (const file of files) {
      const code = readFileSync(new URL(`./ui/${file}`, import.meta.url), "utf8");
      for (const [, value] of code.matchAll(/data-(?:click|change|input|enter|toggle)="([^"]*)"/g))
        for (const [, name] of value.replace(/\$\{[^}]*\}/g, "0").matchAll(/(?:^|;)([a-z]\w*)\(/gi)) used.set(name, file);
    }
    expect(used.size).toBeGreaterThan(50);
    const unknown = [...used].filter(([name]) => {
      try {
        parseAction(`${name}()`, {});
        return false;
      } catch {
        return true;
      }
    });
    expect(unknown).toEqual([]);
  });

  it("have one name each: two pages would take each other's", () => {
    const names = readdirSync(new URL("./ui/", import.meta.url)).filter((f) => f.endsWith(".js")).flatMap((file) => {
      const code = readFileSync(new URL(`./ui/${file}`, import.meta.url), "utf8");
      return [...code.matchAll(/^register\(\{([\s\S]*?)^\}\);/gm)].flatMap(([, body]) => [...body.matchAll(/^  (?:async )?(\w+)\s*[(:,]/gm)].map((m) => m[1]));
    });
    expect(names.length).toBeGreaterThan(100);
    expect(names.filter((name, i) => names.indexOf(name) !== i)).toEqual([]);
  });
  it("pass plain values only", () => {
    register({ testAction: () => {} });
    const el = { value: "typed" };
    expect(parseAction("testAction('a',-2.5,true,null,this.value);testAction()", el)).toEqual([
      ["testAction", ["a", -2.5, true, null, "typed"]],
      ["testAction", []]
    ]);
    for (const bad of ["alert(1)", "testAction(document.cookie)", "testAction('a'+'b')", "testAction('a') alert(1)"]) expect(() => parseAction(bad, el)).toThrow();
  });

  it("take any player's text as one string", () => {
    const text = `Bo's \\ "chest" <img src=x onerror=1>');cutChest('a',0`;
    const quoted = q(text);
    expect(quoted).not.toMatch(/[<>"]/);
    const read = quoted.replace(/&#(\d+);/g, (_: string, c: string) => String.fromCharCode(+c)); // as the browser does
    expect(parseAction(`testAction(${read})`, {})).toEqual([["testAction", [text]]]);
  });
});

describe("plan", () => {
  it("comes back as it was stored", () => {
    state.P.Lymhurst.farm[0] = { type: "farm", k: "CARROT" };
    state.save();
    state.flushSave();
    const text = state.planText();
    state.loadPlan("eu");
    expect(state.P.Lymhurst.farm[0]).toEqual({ type: "farm", k: "CARROT" });
    expect(state.planText()).toBe(text);
    state.loadPlan("us");
    expect(state.P.Lymhurst.farm[0]).toBeFalsy();
  });

  it("starts fresh when the stored one cannot be read", () => {
    kept.set(state.saveKey("eu"), "{broken");
    expect(() => state.loadPlan("eu")).not.toThrow();
    expect(state.S.city).toBe("Lymhurst");
  });
});

describe("sync with the account", () => {
  const row = { P: { Lymhurst: { farm: [{ type: "farm", k: "BEAN" }], small: [] } }, LV: {}, TIMERS: {}, ST: {}, s: {} };
  let saved: { at: number; data: unknown } | null;
  let sent: string[];
  let lost = false;
  beforeEach(() => {
    sync.stopSync();
    lost = false;
    saved = null;
    sent = [];
    setToken(() => "token");
    vi.stubGlobal("fetch", async (url: string, { body }: { body?: string } = {}) => {
      sent.push(url);
      if (body && (saved?.at ?? 0) !== JSON.parse(body).base) return new Response("{}", { status: 409 });
      if (body) saved = { at: (saved?.at ?? 0) + 1e13, data: JSON.parse(body).data };
      if (body && lost) throw new Error("offline");
      const have = Number(new URL(url, "http://x").searchParams.get("have"));
      const mine = saved && (have === saved.at ? { at: saved.at } : saved);
      return new Response(JSON.stringify(body ? { at: saved!.at } : { saved: mine, guild: { info: null, doc: null, v: 0 } }));
    });
  });
  const plant = (k: string) => {
    state.P.Lymhurst.farm[0] = { type: "farm", k };
    state.save();
    state.flushSave();
  };
  const crop = () => state.P.Lymhurst.farm[0]?.k;

  it("sends a new plan once, and does not load it again afterwards", async () => {
    plant("CARROT");
    expect(await sync.startSync("ann", () => {})).toBe("same");
    await sync.pushNow();
    await sync.pushNow();
    expect(sent).toHaveLength(2);
    expect(await sync.startSync("ann", () => {})).toBe("same");
    expect(sent[2]).toContain(`have=${saved!.at}`);
    expect(crop()).toBe("CARROT");
  });
  it("takes the account's plan on a new device", async () => {
    saved = { at: 5, data: row };
    expect(await sync.startSync("ann", () => {})).toBe("taken");
    expect(crop()).toBe("BEAN");
  });
  it("asks when both sides changed", async () => {
    plant("CARROT");
    saved = { at: 5, data: row };
    const choice = await sync.startSync("ann", () => {});
    expect(choice.at).toBe(5);
    expect(crop()).toBe("CARROT");
    choice.pick("account");
    expect(crop()).toBe("BEAN");
  });
  it("does not save over a plan changed on another device meanwhile", async () => {
    plant("CARROT");
    await sync.startSync("ann", () => {});
    await sync.pushNow();
    saved = { at: saved!.at + 1, data: row }; // the phone
    const clash = vi.fn();
    sync.watchSync(clash);
    plant("TURNIP");
    await sync.pushNow();
    expect(clash).toHaveBeenCalledOnce();
    expect(saved!.data).toBe(row);
    const choice = await sync.resync(() => {});
    choice.pick("browser");
    await sync.pushNow();
    expect((saved!.data as any).P.Lymhurst.farm[0].k).toBe("TURNIP");
  });
  it("goes on by itself when only the answer to a save got lost", async () => {
    await sync.startSync("ann", () => {});
    plant("CARROT");
    lost = true;
    await sync.pushNow().catch(() => {});
    lost = false;
    plant("TURNIP");
    const clash = vi.fn();
    sync.watchSync(clash);
    await sync.pushNow();
    expect(clash).toHaveBeenCalledOnce();
    expect(await sync.resync(() => {})).toBe("same");
    await sync.pushNow();
    expect((saved!.data as any).P.Lymhurst.farm[0].k).toBe("TURNIP");
  });
  it("does not count looking around as a change", async () => {
    plant("CARROT");
    await sync.startSync("ann", () => {});
    await sync.pushNow();
    state.S.city = "Martlock";
    state.save();
    state.flushSave();
    saved = { at: saved!.at + 1, data: row }; // the phone
    expect(await sync.startSync("ann", () => {})).toBe("taken");
    expect(crop()).toBe("BEAN");
  });
  it("sends the browser's plan to the next account too", async () => {
    plant("CARROT");
    await sync.startSync("ann", () => {});
    await sync.pushNow();
    sync.stopSync();
    saved = null;
    await sync.startSync("bo", () => {});
    await sync.pushNow();
    expect(saved).not.toBeNull();
  });
});

describe("the guild's shared plan", () => {
  const chest = (id: string) => ({ id, n: id, items: {}, seen: [] });
  let server: { v: number; doc: any };
  let guild: any;
  let failing = false;
  let onFail: any;
  const answer = () => ({ info: { id: "g", name: "Reds", city: "Martlock", role: "leader", members: [] }, doc: structuredClone(server.doc), v: server.v });
  beforeEach(async () => {
    guild = await load("./core/guild.js");
    guild.resetGuild();
    failing = false;
    onFail = vi.fn();
    guild.watchGuild(() => {}, onFail);
    server = { v: 1, doc: { farm: [], st: { farm0: { chests: [chest("a"), chest("b"), chest("c")] } }, rg: [{ id: 1, st: "open", p: [] }, { id: 2, st: "open", p: [] }], sets: [], craft: {}, id: 3 } };
    vi.stubGlobal("fetch", async (url: string, { body }: { body?: string } = {}) => {
      if (failing) throw new Error("offline");
      const sent = body && JSON.parse(body);
      if (url.includes("guild-save")) {
        if (sent.v !== server.v) return new Response(JSON.stringify({ error: "x", now: answer() }), { status: 409 });
        server = { v: server.v + 1, doc: sent.data };
        return new Response(JSON.stringify({ v: server.v }));
      }
      if (url.includes("guild-do")) {
        server.doc.rg.find((r: any) => r.id === sent.id).st = "taken";
        server.v++;
      }
      return new Response(JSON.stringify(answer()));
    });
    await guild.loadGuild();
  });
  const names = () => server.doc.st.farm0.chests.map((c: any) => c.id);

  it("removes the chest that was meant, also when others are gone by then", async () => {
    server.doc.st.farm0.chests.shift(); // another officer removed "a"
    server.v++;
    const find = guild.chestRef("farm0", 1);
    guild.editGuild((doc: any) => find(doc) >= 0 && doc.st.farm0.chests.splice(find(doc), 1));
    await guild.sendGuild();
    expect(names()).toEqual(["c"]);
    expect(guild.guild.v).toBe(server.v);
  });
  it("keeps a change made right before a regear is marked", async () => {
    guild.editGuild((doc: any) => (doc.rg = doc.rg.filter((r: any) => r.id !== 1)));
    await guild.doRegear("take", { id: 2, on: true });
    await guild.sendGuild();
    expect(server.doc.rg).toEqual([{ id: 2, st: "taken", p: [] }]);
    expect(guild.guild.doc.rg).toEqual(server.doc.rg);
  });
  it("looks for newer versions, but not over a change of its own", async () => {
    server.v++;
    server.doc.craft = { T4_BAG: 3 };
    expect(await guild.lookGuild()).toBe(true);
    expect(guild.guild.doc.craft).toEqual({ T4_BAG: 3 });
    guild.editGuild((doc: any) => (doc.craft.T4_BAG = 1));
    server.v++;
    expect(await guild.lookGuild()).toBe(false);
    expect(guild.guild.doc.craft).toEqual({ T4_BAG: 1 });
  });
  it("plays the regears on the example island without a server", async () => {
    const { exampleGuild, EXAMPLE_DEATHS } = await load("./core/guildExample.js");
    guild.setGuild(exampleGuild("Martlock"));
    const { v } = server;
    const rg = () => guild.guild.doc.rg;
    await guild.doRegear("yes", { id: 1 });
    expect(rg()[0]).toMatchObject({ st: "ok", ab: "You" });
    await guild.doRegear("ready", () => ({ id: 1 }));
    expect(rg()[0].st).toBe("open");
    await expect(guild.doRegear("take", { id: 99, on: true })).rejects.toThrow(/not on the list/);
    guild.guild.info.role = "member";
    await expect(guild.doRegear("yes", { id: 2 })).rejects.toThrow(/Only leaders/);
    await guild.doRegear("ask", { d: EXAMPLE_DEATHS[0].d, p: EXAMPLE_DEATHS[0].p, pl: "Mists", no: "" });
    expect(rg().at(-1)).toMatchObject({ w: "You", st: "asked" });
    await expect(guild.doRegear("ask", { ...EXAMPLE_DEATHS[0], pl: "Mists", no: "" })).rejects.toThrow(/already/);
    expect(server.v).toBe(v);
  });
  it("keeps a change while there is no connection and sends it later", async () => {
    failing = true;
    guild.editGuild((doc: any) => (doc.craft.T4_BAG = 1));
    await guild.sendGuild();
    expect(onFail.mock.calls[0][0]).toContain("not saved yet");
    failing = false;
    await guild.sendGuild();
    expect(server.doc.craft).toEqual({ T4_BAG: 1 });
  });
  it("saves the last change of a server the page has left, and stays off the new one", async () => {
    server.v++; // somebody else saved
    guild.editGuild((doc: any) => (doc.craft.T4_BAG = 1));
    const saving = guild.sendGuild();
    guild.resetGuild();
    await saving;
    expect(server.doc.craft).toEqual({ T4_BAG: 1 });
    expect(guild.guild.info).toBeNull();
  });
});

describe("market", () => {
  it("buys in the cheapest city and sells to the best bid", () => {
    market.setPrices({ X: [[120, 0, 100], [80, 95, 0]] }, ["Lymhurst", "Martlock", "Caerleon"]);
    const m = market.mk("X");
    expect(m.low).toEqual({ p: 100, city: "Caerleon" });
    expect(m.best).toEqual({ p: 95, city: "Martlock" });
  });
  it("counts a missing price as missing, not as free", () => {
    market.setPrices(PRICES, ["Lymhurst", "Martlock"]);
    expect(market.buyPrice("T8_NOT_THERE")).toBeNull();
  });
});

describe("chances", () => {
  it("of a harvest add up to one", () => {
    expect(calc.binom(9, 0.33).reduce((sum: number, p: number) => sum + p, 0)).toBeCloseTo(1, 6);
  });
});

describe("chest log", () => {
  const line = (item: string, n: number, at = "2026-12-24 10:00:00") => `"${at}"\t"Ann"\t"${item}"\t"0"\t"1"\t"${n}"`;
  it("books each line once, also when the log is pasted again with new lines on top", () => {
    const chest = { n: "Chest 1", items: {}, seen: [] };
    const first = [line("Elder's Mace", 2), line("Elder's Mace", 2)];
    expect(places.bookLog(chest, places.parseChestLog(first.join("\n")))).toHaveLength(2);
    expect(chest.items).toEqual({ "Elder's Mace|0": 4 });
    const again = [line("Elder's Mace", -4, "2026-12-24 11:00:00"), ...first];
    expect(places.bookLog(chest, places.parseChestLog(again.join("\n")))).toHaveLength(1);
    expect(chest.items).toEqual({});
  });
  it("finds items by the name with its apostrophe", () => {
    state.ST.Lymhurst = { bank: { chests: [{ n: "Ann's", items: { "Elder's Mace|0": 1 }, seen: [] }] } };
    const list = places.placesOf("Lymhurst");
    expect(places.findIn(list, "elder's mace").items).toHaveLength(1);
    expect(places.findIn(list, "ann's").chests).toHaveLength(1);
  });
  it("skips what is no log line", () => {
    expect(places.parseChestLog("hello\n\n\"a\"\t\"b\"")).toEqual([]);
  });
});

describe("mounts", () => {
  // one city, sell orders only: what is sold brings 93.5 % of it (4 % tax with premium, 2.5 % order fee)
  const AFTER = 0.935;
  const FEE = (value: number) => value * 0.1125 * 10;
  const pets = async () => (await load("./core/data.js")).PETS;
  const prices = (list: Record<string, number>) => market.setPrices(Object.fromEntries(Object.entries(list).map(([id, p]) => [id, [[p], [0]]])), ["Lymhurst"]);
  const find = async (id: string) => (await pets()).find((a: any) => a.id === id);
  const FOOD = { T1_CARROT: 100 };

  it("count the baby, food, saddle, station and tax", async () => {
    prices({ ...FOOD, T5_FARM_HORSE_BABY: 200000, T5_FARM_HORSE_GROWN: 50000, T5_MOUNT_HORSE: 120000, T5_LEATHER: 1000 });
    const r = calc.pet(await find("T5_FARM_HORSE_BABY"), false);
    const saddle = 20000 / 1.18 + FEE(20 * 32);
    const food = ((504000 / 116.67) * 100) / 48;
    expect(r.way).toBe("mount");
    expect(r.mount.cost).toBeCloseTo(saddle, 4);
    expect(r.each).toBeCloseTo(120000 * AFTER - saddle - food - 200000 * (1 - 0.7867), 4);
    expect(r.day).toBeCloseTo((r.each * 9 * 24) / 70, 4); // nine on a pasture, 140 hours, half with premium
  });

  it("sell a second baby, they do not count it at the price of a new one", async () => {
    prices({ ...FOOD, T5_FARM_HORSE_BABY: 200000, T5_FARM_HORSE_GROWN: 50000 });
    const a = await find("T5_FARM_HORSE_BABY");
    const spare = 0.7867 + 3 * 0.0889 - 1;
    const wet = calc.pet(a, true);
    expect(wet.each).toBeCloseTo(50000 * AFTER - wet.food + spare * 200000 * AFTER, 4);
  });

  it("never get faction tokens back", async () => {
    prices({ T5_LEATHER: 1000, T1_FACTION_FOREST_TOKEN_1: 5000 });
    const { MOUNTS } = await load("./core/data.js");
    const boar = MOUNTS.find((m: any) => m.id === "T5_MOUNT_DIREBOAR_FW_LYMHURST");
    expect(calc.saddleCost(boar).cost).toBeCloseTo(20000 / 1.18 + 25000 + FEE(640), 4);
    expect(calc.saddleCost(boar, true).cost).toBeCloseTo(20000 / 1.77 + 25000 + FEE(640), 4);
  });

  it("are not saddled with a material nobody sells", async () => {
    prices({ T6_MEAT: 100, T5_FARM_DIREBOAR_FW_LYMHURST_BABY: 1000, T5_FARM_DIREBOAR_FW_LYMHURST_GROWN: 60000, T5_MOUNT_DIREBOAR_FW_LYMHURST: 300000, T5_LEATHER: 1000 });
    expect(calc.pet(await find("T5_FARM_DIREBOAR_FW_LYMHURST_BABY"), false).way).toBe("grown");
  });

  it("have the Swiftclaw's market id, also from a chest", () => {
    prices({ "T5_MOUNT_COUGAR_KEEPER@1": 90000 });
    expect(market.itemOf("Swiftclaw|1").id).toBe("T5_MOUNT_COUGAR_KEEPER@1");
    expect(market.itemPrice("Swiftclaw|1")).toBe(90000);
  });

  it("use the focus and the building of their kind on the island", async () => {
    const { BUILD, spotCost } = await load("./core/data.js");
    prices({ ...FOOD, T5_FARM_HORSE_BABY: 1000, T1_WOOD: 1, T6_METALBAR: 9999 });
    state.P.Lymhurst.farm[0] = { type: "kennel", id: "T5_FARM_HORSE_BABY" };
    const r = calc.pet(await find("T5_FARM_HORSE_BABY"), true);
    expect(calc.islandTotals("Lymhurst").focus).toBeCloseTo((r.focus * 9 * 24) / 70, 4);
    expect(spotCost({ type: "kennel", id: "T5_FARM_HORSE_BABY" }, (id: string) => (id === "T5_FARM_HORSE_BABY" ? 1000 : id === "T1_WOOD" ? 1 : 0))).toBe(9000 + BUILD.pasture[0][1]);
  });
});

describe("laborers and butchers", () => {
  const prices = (list: Record<string, number>) => market.setPrices(Object.fromEntries(Object.entries(list).map(([id, p]) => [id, [[p], [0]]])), ["Lymhurst"]);

  it("give the journal back empty", async () => {
    const { LAB } = await load("./core/data.js");
    prices({ T5_ROCK: 1000, T5_JOURNAL_STONE_EMPTY: 3000, T5_JOURNAL_STONE_FULL: 20000 });
    const r = calc.labor(LAB.find((l: any) => l.k === "STONE"), 5, 1.5);
    expect(r.profitFill).toBeCloseTo(32 * 1.5 * 935, 4);
    expect(r.profitFull).toBeCloseTo(32 * 1.5 * 935 - 20000 + 3000 * 0.935, 4);
  });

  it("get more meat in the animal's city", async () => {
    const { LIVE } = await load("./core/data.js");
    prices({ T5_MEAT: 100, T5_CABBAGE: 100 });
    const goose = LIVE.find((a: any) => a.k === "GOOSE");
    expect(calc.livestock(goose, "butcher", false, "Lymhurst").meatEach).toBeCloseTo(18 * (2 - 1 / 1.28), 6);
    expect(calc.livestock(goose, "butcher", false, "Martlock").meatEach).toBeCloseTo(18 * (2 - 1 / 1.18), 6);
  });

  it("sell the babies that come back on top", async () => {
    const { LIVE } = await load("./core/data.js");
    prices({ T5_FARM_GOOSE_BABY: 9000, T5_FARM_GOOSE_GROWN: 20000, T5_CABBAGE: 100 });
    const r = calc.livestock(LIVE.find((a: any) => a.k === "GOOSE"), "sell", true, "Martlock");
    expect(r.babyCost).toBeCloseTo(-0.2 * 9000 * 0.935, 4);
  });
});

describe("a player's picture", () => {
  it("stands for the avatar and ring the killboard names", () => {
    expect(avatarItem("AVATAR_WOLF_01")).toBe("T6_MOUNT_DIREWOLF");
    expect(avatarItem("GVGSEASON_22_GOLD")).toBe("T7_2H_BOW");
    expect(avatarItem(undefined, "Leon")).toBe(avatarItem("SOMETHING_NEW", "Leon"));
    expect(avatarItem("__proto__", "x")).toMatch(/^T\d_HEAD_/);
    expect(["RING_GVGSEASONREWARD_GOLD", "RING1", "", undefined].map(ringLook)).toEqual(["gold", "iron", "none", "none"]);
  });
});

describe("the search of the bank", () => {
  const chest = (raw: string) => ({ raw });
  const isles = [
    { name: "Martlock", city: "Martlock", raw: "Mira", houses: [{ key: "bank", raw: "Bank", chests: Array.from({ length: 40 }, (_, i) => chest(`Chest ${i + 1}`)) }, { key: "farm2", raw: "Warrior", chests: [chest("Loot"), chest("Chest 23")] }] },
    { name: "Lymhurst", city: "Lymhurst", raw: "Mira", houses: [{ key: "bank", raw: "Bank", chests: [chest("Runes 230")] }] }
  ];
  const items = [{ raw: "Elder's Rune", id: "T8_RUNE" }, { raw: "Adept's Rune", id: "T4_RUNE" }, { raw: "Loot Bag", id: "T4_X" }];
  const find = (text: string) => findInBank(isles, items, text);
  const chests = (text: string) => find(text).chests.list.map(({ h, c }: any) => `${h.raw} ${c.raw}`);
  it("finds a chest by its number, in every way one writes it", () => {
    for (const text of ["23", "chest 23", "Kiste 23", "truhe 23"]) expect(chests(text).slice(0, 2)).toEqual(["Bank Chest 23", "Warrior Chest 23"]);
    expect(chests("23")).toEqual(["Bank Chest 23", "Warrior Chest 23", "Bank Runes 230"]);
    expect(find("23").items.list).toEqual([]);
    expect(chests("chest 23 warrior")).toEqual(["Warrior Chest 23"]);
    expect(find("chest")).toMatchObject({ chests: { more: 37 }, places: { list: [] }, items: { list: [] } });
  });
  it("finds banks, houses, islands and items by their names", () => {
    const places = (text: string) => find(text).places.list.map(({ x, h }: any) => `${x.city}${h ? ` ${h.raw}` : ""}`);
    expect(places("bank")).toEqual(["Martlock Bank", "Lymhurst Bank"]);
    expect(places("bank lym")).toEqual(["Lymhurst Bank"]);
    expect(places("martl")).toEqual(["Martlock"]);
    expect(places("warr")).toEqual(["Martlock Warrior"]);
    expect(chests("loot")).toEqual(["Warrior Loot"]);
    expect(fitsItem("kiste 23", "Adept's Rune t4", ["Loot Warrior Lymhurst", "Chest 23 Bank Lymhurst"])).toBe(true);
    expect(fitsItem("rune t8", "Adept's Rune t4", ["Chest 8 Bank"])).toBe(false);
    expect(fitsItem("", "Adept's Rune t4", [])).toBe(true);
    expect(find("rune t4").items.list.map((o: any) => o.x.id)).toEqual(["T4_RUNE"]);
    expect(find("")).toEqual({ chests: { list: [], more: 0 }, places: { list: [], more: 0 }, items: { list: [], more: 0 } });
  });
});

describe("what is worth crafting for the Black Market", () => {
  it("counts materials, what a station gives back, the artefact and the tax", async () => {
    const { materialCost, worthCrafting, bestOf } = await load("./core/bmCraft.js");
    const { names } = await load("./core/data.js");
    Object.assign(names, { T4_BAG: "Adept's Bag", T5_BAG: "Expert's Bag" });
    const recipes = new Map<string, any>([
      ["T4_BAG", { mats: [["T4_CLOTH", 10]] }],
      ["T5_BAG", { mats: [["T4_CLOTH", 10], ["T5_ARTEFACT_BAG", 1]] }],
      ["T6_POTION_HEAL", { mats: [["T4_CLOTH", 10]], out: 5 }],
      ["T5_HEAD_CLOTH_ROYAL", { mats: [["T4_CLOTH", 1]] }],
      ["T7_BAG", { mats: [["T7_CLOTH", 8]] }]
    ]);
    const prices = new Map([["T4_CLOTH", 100], ["T5_ARTEFACT_BAG", 500]]);
    expect(materialCost({ prices, recipes }, "T4_BAG")).toBeCloseTo(848);
    expect(materialCost({ prices, recipes }, "T5_BAG")).toBeCloseTo(1348); // the artefact does not come back
    expect(materialCost({ prices, recipes }, "T6_POTION_HEAL")).toBeCloseTo(169.6);
    // royal gear needs sigils our recipes do not know; a missing price is not free
    expect(materialCost({ prices, recipes }, "T5_HEAD_CLOTH_ROYAL")).toBeNull();
    expect(materialCost({ prices, recipes }, "T7_BAG")).toBeNull();
    const table = worthCrafting({ market: [["T4_BAG", 2000, 50], ["T5_BAG", 2000, 4], ["T5_HEAD_CLOTH_ROYAL", 9e5, 24], ["T7_BAG", 9e5, 24], ["T4_UNKNOWN", 5, 5]], prices, recipes, tax: 0.04 });
    expect(table.get("T4_BAG").gain).toBeCloseTo(1072);
    expect(table.has("T4_UNKNOWN")).toBe(false);
    // 50 a day count as 20, so nobody floods the market
    expect(bestOf(table).map((x: any) => [x.key, Math.round(x.day)])).toEqual([["Adept's Bag|0", 21440], ["Expert's Bag|0", 2288]]);
  });
});

describe("the guild hall", () => {
  it("writes down the lines of a log, the same ones together, the newest first", () => {
    const doc: any = {};
    const now = 1e12;
    const row = (who: string, k: string, n: number, at: number) => ({ who, k, n, at });
    noteGuildLog(doc, "farm0", "Tank", [row("Bo", "Mace|0", 2, now - 9e6), row("Bo", "Mace|0", 1, now - 9e6 + 60e3), row("Cy", "Ring|0", -1, 0), row("Bo", "Bag|0", 1, now - 5e6), row("Bo", "Bag|0", -1, now - 5e6)], now);
    expect(doc.mv).toEqual([{ at: now, w: "Cy", k: "Ring|0", n: -1, h: "farm0", b: "Tank" }, { at: now - 9e6 + 60e3, w: "Bo", k: "Mace|0", n: 3, h: "farm0", b: "Tank" }]);
    noteGuildLog(doc, "farm0", "Tank", Array.from({ length: MOVES_MAX + 9 }, (_, i) => row("Bo", `X${i}|0`, 1, i + 1)), now);
    expect([doc.mv.length, doc.mv[0].w]).toEqual([MOVES_MAX, "Cy"]);
  });
  it("lists everybody of the guild and the island once, with fights and regears", async () => {
    const { albion, loadAlbion, roster, playerOf, fightOfDeath } = await load("./core/guildAlbion.js");
    const { exampleGuild } = await load("./core/guildExample.js");
    const guild = await load("./core/guild.js");
    guild.setGuild(exampleGuild("Lymhurst"));
    await loadAlbion(() => {});
    const all = roster();
    expect(new Set(all.map((x: any) => x.name.toLowerCase())).size).toBe(all.length);
    const mira = all.find((x: any) => x.name === "Mira");
    expect(mira.here).toBeTruthy();
    expect(mira.of.gains[7].total).toBeGreaterThan(0);
    expect(all.some((x: any) => x.of && !x.here)).toBe(true);
    expect(mira.fights[1]).toBe(albion.fights.length);
    const asked = guild.guild.doc.rg.find((r: any) => r.st === "asked" && r.d?.b);
    expect(playerOf(asked).of.name).toBe(asked.w);
    expect(fightOfDeath(asked.d).id).toBe(asked.d.b);
  });
});
