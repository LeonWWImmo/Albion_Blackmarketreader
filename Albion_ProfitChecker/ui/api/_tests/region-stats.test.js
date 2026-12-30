import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { isAutomated, readVisit, reportWeeks, weeklyReport } from "../_lib/regionStats.js";

const SITE = "https://blackmarketreader.com";
const CHROME = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/141.0 Safari/537.36";

describe("readVisit", () => {
  it("takes a known region and a pick flag", () => {
    expect(readVisit({ region: "asia", pick: true })).toEqual({ region: "asia", pick: true });
    expect(readVisit({ region: "eu" })).toEqual({ region: "eu", pick: false });
    expect(readVisit({ region: "us", pick: "yes" })).toEqual({ region: "us", pick: false });
  });
  it("takes a known look with it", () => {
    expect(readVisit({ region: "eu", look: "city", own: true })).toEqual({ region: "eu", pick: false, look: "city", own: true });
    expect(readVisit({ region: "eu", look: "dark" })).toEqual({ region: "eu", pick: false, look: "dark", own: false });
    expect(readVisit({ region: "eu", look: "pink", own: true })).toEqual({ region: "eu", pick: false });
  });
  it("refuses anything else", () => {
    for (const body of [null, "eu", {}, { region: "EU" }, { region: "mars" }, { region: ["eu"] }]) expect(readVisit(body)).toBeNull();
  });
});

describe("isAutomated", () => {
  it("knows bots and headless browsers, not visitors", () => {
    expect(isAutomated("Mozilla/5.0 (compatible; Googlebot/2.1)")).toBe(true);
    expect(isAutomated("Mozilla/5.0 HeadlessChrome/141.0")).toBe(true);
    expect(isAutomated(CHROME)).toBe(false);
    expect(isAutomated(undefined)).toBe(false);
  });
});

describe("reportWeeks", () => {
  it("is the last full Monday-to-Sunday week and the one before", () => {
    // Monday 2026-12-21 08:00 UTC, when the cron runs
    expect(reportWeeks(new Date("2026-12-21T08:00:00Z"))).toEqual({ from: "2026-12-14", to: "2026-12-20", previousFrom: "2026-12-07", previousTo: "2026-12-13" });
    // any day of the same week reports the same week
    expect(reportWeeks(new Date("2026-12-27T23:59:00Z")).from).toBe("2026-12-14");
    // across the new year
    expect(reportWeeks(new Date("2027-01-04T08:00:00Z"))).toEqual({ from: "2026-12-28", to: "2027-01-03", previousFrom: "2026-12-21", previousTo: "2026-12-27" });
  });
});

describe("weeklyReport", () => {
  const now = new Date("2026-12-21T08:00:00Z");
  const rows = [
    { day: "2026-12-14", region: "eu", visits: 600, picks: 40 },
    { day: "2026-12-20", region: "eu", visits: 400, picks: 10 },
    { day: "2026-12-15", region: "us", visits: 300, picks: 20 },
    { day: "2026-12-20", region: "asia", visits: 100, picks: 30 },
    // the week before
    { day: "2026-12-10", region: "eu", visits: 800, picks: 5 },
    { day: "2026-12-13", region: "us", visits: 400, picks: 5 },
    // outside both weeks: ignored
    { day: "2026-12-06", region: "asia", visits: 999, picks: 9 },
    { day: "2026-12-21", region: "asia", visits: 999, picks: 9 }
  ];

  it("lists every region by visits with share, new players and the change", () => {
    const { content, allowed_mentions } = weeklyReport(rows, now);
    expect(allowed_mentions).toEqual({ parse: [] });
    expect(content).toContain("Players per server** · Dec 14 – Dec 20");
    const table = content.split("```")[1].trim().split("\n");
    expect(table[0]).toMatch(/^Server\s+Visits\s+Share\s+New\s+Last week$/);
    expect(table[1]).toMatch(/^Europe\s+1,000\s+71%\s+50\s+\+25%$/);
    expect(table[2]).toMatch(/^America\s+300\s+21%\s+20\s+-25%$/);
    expect(table[3]).toMatch(/^Asia\s+100\s+7%\s+30\s+new$/);
    expect(table[4]).toMatch(/^Total\s+1,400\s+100\s+\+17%$/);
  });

  it("shows the looks of the week once some were counted", () => {
    expect(weeklyReport(rows, now).content).not.toContain("Light, dark or city");
    const looks = [
      { week: "2026-12-14", look: "dark", people: 300, own: 100 },
      { week: "2026-12-14", look: "light", people: 100, own: 90 }
    ];
    const table = weeklyReport(rows, now, looks).content.split("```")[3].trim().split("\n");
    expect(table[1]).toMatch(/^Dark\s+300\s+75%\s+100$/);
    expect(table[2]).toMatch(/^Light\s+100\s+25%\s+90$/);
    expect(table[3]).toMatch(/^City\s+0\s+0%\s+0$/);
  });

  it("still reports a week without any count", () => {
    const table = weeklyReport([], now).content.split("```")[1].trim().split("\n");
    expect(table).toHaveLength(5);
    expect(table[1]).toMatch(/^\w+\s+0\s+-\s+0\s+-$/);
  });
});

describe("POST /api/stats and GET /api/stats/weekly", () => {
  let rpc, select, posts, handler;

  function response() {
    const res = { statusCode: 0, body: null };
    res.status = (code) => ((res.statusCode = code), res);
    res.send = (body) => ((res.body = body), res);
    res.json = (body) => ((res.body = body), res);
    res.end = () => res;
    return res;
  }

  beforeEach(async () => {
    vi.resetModules();
    rpc = vi.fn(async () => ({ error: null }));
    select = vi.fn(async () => ({ data: [{ day: "2026-12-15", region: "asia", visits: 5, picks: 2 }], error: null }));
    const query = { select: () => query, gte: () => query, lte: () => select() };
    vi.doMock("../_lib/guildStore.js", () => ({ liveGuildStore: () => ({ db: { rpc, from: () => query } }) }));
    vi.stubEnv("CRON_SECRET", "cron");
    vi.stubEnv("DISCORD_BOT_TOKEN", "bot");
    posts = [];
    vi.stubGlobal("fetch", vi.fn(async (url, init) => (posts.push({ url, init }), { ok: true, status: 200 })));
    handler = (await import("../stats.js")).default;
  });
  afterEach(() => {
    vi.doUnmock("../_lib/guildStore.js");
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  const post = async (body, headers = {}) => {
    const res = response();
    await handler({ method: "POST", query: {}, headers: { origin: SITE, "user-agent": CHROME, "x-forwarded-for": "1.2.3.4", ...headers }, body }, res);
    return res;
  };

  it("counts a visit and a pick", async () => {
    expect((await post({ region: "eu" })).statusCode).toBe(204);
    expect((await post(JSON.stringify({ region: "asia", pick: true }))).statusCode).toBe(204);
    expect(rpc.mock.calls).toEqual([
      ["count_region_visit", { p_region: "eu", p_pick: false }],
      ["count_region_visit", { p_region: "asia", p_pick: true }]
    ]);
  });

  it("counts a look, and goes on without its table", async () => {
    expect((await post({ region: "eu", look: "dark", own: true })).statusCode).toBe(204);
    expect(rpc.mock.calls[1]).toEqual(["count_look", { p_look: "dark", p_own: true }]);
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    rpc.mockResolvedValueOnce({ error: null }).mockResolvedValueOnce({ error: { code: "PGRST202", message: "missing" } });
    expect((await post({ region: "eu", look: "dark" })).statusCode).toBe(204);
    expect(log).not.toHaveBeenCalled();
  });

  it("refuses other sites, other methods and bad bodies", async () => {
    expect((await post({ region: "eu" }, { origin: "https://evil.example" })).statusCode).toBe(403);
    expect((await post({ region: "mars" })).statusCode).toBe(400);
    const res = response();
    await handler({ method: "GET", query: {}, headers: { origin: SITE }, body: null }, res);
    expect(res.statusCode).toBe(405);
    expect(rpc).not.toHaveBeenCalled();
  });

  it("drops bots and floods without counting", async () => {
    expect((await post({ region: "eu" }, { "user-agent": "Googlebot/2.1" })).statusCode).toBe(204);
    for (let i = 0; i < 35; i++) await post({ region: "us" }, { "x-forwarded-for": "9.9.9.9" });
    expect(rpc).toHaveBeenCalledTimes(30);
  });

  it("answers 500 when the database refuses", async () => {
    rpc.mockResolvedValueOnce({ error: { message: "function missing" } });
    vi.spyOn(console, "error").mockImplementation(() => {});
    expect((await post({ region: "eu" })).statusCode).toBe(500);
  });

  const weekly = async (headers, query = {}) => {
    const res = response();
    await handler({ method: "GET", query: { action: "weekly", ...query }, headers }, res);
    return res;
  };

  it("posts the weekly report only for Vercel Cron", async () => {
    expect((await weekly({})).statusCode).toBe(401);
    expect((await weekly({ authorization: "Bearer wrong" })).statusCode).toBe(401);
    const res = await weekly({ authorization: "Bearer cron" });
    expect(res.statusCode).toBe(200);
    expect(posts).toHaveLength(1);
    expect(posts[0].url).toBe("https://discord.com/api/v10/channels/1584293071045267547/messages");
    expect(posts[0].init.headers.Authorization).toBe("Bot bot");
    expect(JSON.parse(posts[0].init.body).content).toContain("Players per server");
  });

  it("shows the report without posting on ?dry=1", async () => {
    const res = await weekly({ authorization: "Bearer cron" }, { dry: "1" });
    expect(res.statusCode).toBe(200);
    expect(res.body.content).toContain("Players per server");
    expect(posts).toHaveLength(0);
  });
});
