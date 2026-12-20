import { describe, expect, it } from "vitest";
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { AODP_WORKFLOWS, aodpThrottles, ago, auditSummary, buildCard, buildCoverageMessage, cardHtml, cityCoverage, coverageCardHtml, coverageProblems, dailyPost, dailyPosts, gameDayStart, killboardSection, missingFileLevel, oldErrorPosts, overall } from "./health-check.mjs";

const at = Date.parse("2026-11-04T14:02:00Z");
const ok = (label) => ({ label, status: "ok", value: "1/1", caption: "fine", summary: "1/1 fine", problems: [] });
const report = (sections, speed = []) => ({ at, seconds: 95, sections, speed });

describe("daily post", () => {
  const run = (updated, more = {}) => ({ display_title: "Discord Daily Update", status: "completed", conclusion: "success", updated_at: updated, ...more });
  it("counts the game day from the 10:00 UTC reset", () => {
    expect(new Date(gameDayStart(Date.parse("2026-12-15T14:00:00Z"))).toISOString()).toBe("2026-12-15T10:00:00.000Z");
    expect(new Date(gameDayStart(Date.parse("2026-12-15T07:46:00Z"))).toISOString()).toBe("2026-12-14T10:00:00.000Z");
  });
  it("shows when the post went out, not a run that only skipped", () => {
    const now = Date.parse("2026-12-15T14:00:00Z");
    expect(dailyPost([run("2026-12-15T10:16:00Z"), run("2026-12-15T10:47:00Z", { posted: true })], now)).toMatchObject({ status: "ok", value: "10:47" });
    expect(dailyPost([run("2026-12-15T10:16:00Z")], now)).toMatchObject({ status: "fail", value: "MISSING" });
  });
  it("waits for a running job, is not due before 11:00 UTC, says when a run failed", () => {
    expect(dailyPost([run("2026-12-15T10:16:00Z", { status: "in_progress", conclusion: null })], Date.parse("2026-12-15T12:00:00Z"))).toMatchObject({ status: "warn", value: "WAITING" });
    expect(dailyPost([], Date.parse("2026-12-15T10:30:00Z"))).toMatchObject({ status: "ok", value: "LATER" });
    expect(dailyPost([run("2026-12-15T11:00:00Z", { conclusion: "failure" })], Date.parse("2026-12-15T14:00:00Z"))).toMatchObject({ status: "fail", problems: ["today's run failed"] });
  });
  it("checks Asia's post too, from its 23:00 UTC reset", () => {
    expect(new Date(gameDayStart(Date.parse("2026-12-15T14:00:00Z"), 23)).toISOString()).toBe("2026-12-14T23:00:00.000Z");
    const now = Date.parse("2026-12-15T14:00:00Z");
    const eu = run("2026-12-15T10:47:00Z", { created_at: "2026-12-15T10:15:00Z", posted: true });
    const asia = run("2026-12-14T23:16:00Z", { display_title: "Discord Daily Update Asia", created_at: "2026-12-14T23:15:00Z", posted: true });
    expect(dailyPosts([eu, asia], now)).toMatchObject({ status: "ok", value: "10:47", caption: "daily post (UTC) · Asia 23:16", problems: [] });
    // the Asia post of the day before does not count
    const old = { ...asia, created_at: "2026-12-13T23:15:00Z", updated_at: "2026-12-13T23:16:00Z" };
    expect(dailyPosts([eu, old], now)).toMatchObject({ status: "fail", problems: ["Asia: no daily post today"] });
    // between 23:00 and 00:00 UTC the new Asia post is not due yet
    expect(dailyPosts([eu], Date.parse("2026-12-15T23:20:00Z")).status).toBe("ok");
  });
});

describe("killboard", () => {
  const up = (ms) => ({ state: "ok", code: 200, ms });
  it("is ok when every killboard answers and every marked guild is synced", () => {
    expect(killboardSection({ killboard: { eu: up(120), us: up(180), asia: up(300) }, lateSyncs: 0 })).toMatchObject({ status: "ok", value: "OK", caption: "EU 120 ms · US 180 ms · ASIA 300 ms", problems: [] });
  });
  it("fails when Albion blocks our server, and says where", () => {
    const s = killboardSection({ killboard: { eu: up(120), us: { state: "blocked", code: 403, ms: 30 }, asia: up(1) }, lateSyncs: 0 });
    expect(s).toMatchObject({ status: "fail", value: "BLOCKED", caption: "EU 120 ms · US blocked · ASIA 1 ms" });
    expect(s.problems[0]).toContain("US killboard blocks our server");
  });
  it("warns when a killboard is down, fails when the sync is late", () => {
    expect(killboardSection({ killboard: { eu: { state: "down", code: 502, ms: 8000 }, us: up(1), asia: up(1) }, lateSyncs: 0 })).toMatchObject({ status: "warn", value: "DOWN", problems: [expect.stringContaining("HTTP 502")] });
    expect(killboardSection({ killboard: { eu: up(1), us: up(1), asia: { state: "down", code: 0, ms: 16000 } }, lateSyncs: 0 })).toMatchObject({ status: "warn", problems: [expect.stringContaining("ASIA killboard did not answer")] });
    expect(killboardSection({ killboard: { eu: up(1), us: up(1), asia: up(1) }, lateSyncs: 2 })).toMatchObject({ status: "fail", value: "LATE", problems: [expect.stringContaining("2 marked guild(s)")] });
    expect(killboardSection({ killboard: { eu: up(1), us: up(1), asia: up(1) }, lateSyncs: null })).toMatchObject({ status: "warn" });
  });
});

describe("overall", () => {
  it("takes the worst status", () => {
    expect(overall([ok("A")])).toBe("ok");
    expect(overall([ok("A"), { ...ok("B"), status: "warn" }])).toBe("warn");
    expect(overall([{ ...ok("A"), status: "fail" }, { ...ok("B"), status: "warn" }])).toBe("fail");
  });
});

describe("status picture", () => {
  it("has one tile per area and colours the headline by the worst status", () => {
    const html = cardHtml(report([ok("GitHub"), { ...ok("Website"), status: "fail", value: "23/24" }], [{ page: "/", ms: 1700 }]));
    expect(html.match(/class="tile[ "]/g)).toHaveLength(2);
    expect(html).toContain("Something is broken");
    expect(html).toContain('class="tile bad" style="--c:#ef4444"');
    expect(html).toContain("23/24");
    expect(html).toContain("Wed 4 Nov");
    expect(html).toContain("<b>Home</b>");
  });

  it("escapes what it shows", () => {
    expect(cardHtml(report([{ ...ok("GitHub"), caption: "<script>" }]))).toContain("&lt;script&gt;");
  });

  it("leaves the speed panel out when no page loaded", () => {
    expect(cardHtml(report([ok("GitHub")]))).not.toContain("PAGE SPEED");
  });
});

describe("Discord message", () => {
  it("is the picture and the buttons when everything is fine", () => {
    const message = buildCard(report([ok("GitHub"), ok("Website")]), { runUrl: "https://run" });
    const box = message.components[0];
    expect(box.accent_color).toBe(0x22c55e);
    expect(box.components.map((c) => c.type)).toEqual([10, 12, 1]);
    expect(box.components[0].content).toContain("ALL SYSTEMS CLEAN");
    expect(box.components[1].items[0].media.url).toBe("attachment://health-card.png");
    expect(message.attachments).toEqual([{ id: 0, filename: "health-card.png" }]);
    expect(message.allowed_mentions).toEqual({ parse: [] });
  });

  it("lists only the areas with problems below the picture, kept short", () => {
    const problems = ["a", "b", "c", "d", "e", "f"];
    const message = buildCard(report([ok("GitHub"), { ...ok("Data"), status: "fail", problems }]));
    const box = message.components[0];
    expect(box.accent_color).toBe(0xef4444);
    const list = box.components.find((c) => c.type === 10 && c.content.includes("What needs a look")).content;
    expect(list).toContain("**Data**");
    expect(list).not.toContain("**GitHub**");
    expect(list).toContain("-# ↳ d");
    expect(list).not.toContain("-# ↳ e");
    expect(list).toContain("-# ↳ and 2 more");
  });

  it("falls back to a text list without the picture", () => {
    const message = buildCard(report([ok("GitHub")]), { picture: false });
    expect(message.attachments).toBeUndefined();
    expect(message.components[0].components[1]).toEqual({ type: 10, content: "✅ **GitHub** · 1/1 fine" });
  });

  it("stays under Discord's text limit on a very bad day", () => {
    const long = Array.from({ length: 4 }, () => "x".repeat(400));
    const sections = Array.from({ length: 12 }, (_, i) => ({ ...ok(`S${i}`), status: "fail", problems: long }));
    const list = buildCard(report(sections)).components[0].components.find((c) => c.type === 10 && c.content.includes("What needs a look")).content;
    expect(list.length).toBeLessThan(4000);
    expect(list).toContain("-# and more");
  });
});

describe("price coverage", () => {
  const data = {
    cities: ["Lymhurst", "Caerleon", "Brecilien"],
    items: [
      { prices: { Lymhurst: 10, Caerleon: 12, Brecilien: 0 } },
      { prices: { Lymhurst: 11, Brecilien: 9 } },
      { prices: { Lymhurst: 12 } },
      { prices: { Lymhurst: 13 } }
    ]
  };

  it("counts the items with a price per city", () => {
    expect(cityCoverage(data)).toEqual([
      { city: "Lymhurst", percent: 100 },
      { city: "Caerleon", percent: 25 },
      { city: "Brecilien", percent: 25 }
    ]);
  });

  it("warns below 50 %, fails below 25 %, and asks half of that from Brecilien", () => {
    expect(coverageProblems("us", [{ city: "Caerleon", percent: 3 }])).toEqual({ level: "warn", problems: ["US Caerleon: only 3% of the materials have a price"] });
    expect(coverageProblems("us", [{ city: "Thetford", percent: 0 }]).level).toBe("fail");
    expect(coverageProblems("eu", [{ city: "Caerleon", percent: 40 }]).level).toBe("warn");
    expect(coverageProblems("eu", [{ city: "Brecilien", percent: 28 }]).level).toBeNull();
    expect(coverageProblems("eu", [{ city: "Brecilien", percent: 10 }]).level).toBe("warn");
    expect(coverageProblems("eu", [{ city: "Lymhurst", percent: 97 }])).toEqual({ level: null, problems: [] });
  });

  it("only warns about an empty city on Asia (few players upload there), unless every city is empty", () => {
    expect(coverageProblems("asia", [{ city: "Lymhurst", percent: 40 }, { city: "Fort Sterling", percent: 0 }])).toEqual({
      level: "warn",
      problems: ["ASIA Lymhurst: only 40% of the materials have a price", "ASIA Fort Sterling: only 0% of the materials have a price"]
    });
    expect(coverageProblems("asia", [{ city: "Lymhurst", percent: 0 }, { city: "Fort Sterling", percent: 0 }]).level).toBe("fail");
    expect(coverageProblems("eu", [{ city: "Lymhurst", percent: 40 }, { city: "Fort Sterling", percent: 0 }]).level).toBe("fail");
  });

  it("sorts the servers Europe, America, Asia in the card and in the public post", () => {
    const coverage = [{ region: "asia", cities: [{ city: "Lymhurst", percent: 40 }] }, { region: "us", cities: cityCoverage(data) }, { region: "eu", cities: [{ city: "Lymhurst", percent: 90 }] }];
    const html = coverageCardHtml({ at, coverage });
    expect(html.indexOf("Europe")).toBeLessThan(html.indexOf("America"));
    expect(html.indexOf("America")).toBeLessThan(html.indexOf("Asia"));
    const lines = JSON.stringify(buildCoverageMessage({ coverage }));
    expect(lines.indexOf("**Europe**")).toBeLessThan(lines.indexOf("**America**"));
    expect(lines.indexOf("**America**")).toBeLessThan(lines.indexOf("**Asia**"));
    const grid = cardHtml({ ...report([ok("Data")]), coverage });
    expect(grid.indexOf(">EU<")).toBeLessThan(grid.indexOf(">US<"));
    expect(grid.indexOf(">US<")).toBeLessThan(grid.indexOf(">ASIA<"));
  });

  it("draws the coverage grid", () => {
    const html = cardHtml({ ...report([ok("Data")]), coverage: [{ region: "us", cities: cityCoverage(data) }] });
    expect(html).toContain("PRICE COVERAGE");
    expect(html).toContain("<th>CAE</th>");
    expect(html).toContain('<span style="--c:#ef4444">25</span>');
  });

  it("draws the public picture per server, with the age of the prices", () => {
    const at = Date.parse("2026-11-17T14:00:00Z");
    const coverage = [
      { region: "us", cities: cityCoverage(data), generatedAt: "2026-11-17T08:00:00Z" },
      { region: "eu", cities: [{ city: "Lymhurst", percent: 90 }], generatedAt: null }
    ];
    const html = coverageCardHtml({ at, coverage });
    expect(html.indexOf("Europe")).toBeLessThan(html.indexOf("America"));
    expect(html).toContain("prices from 6 h ago");
    expect(html).toContain("<b>Brecilien</b><strong>25<small>%</small>");
    expect(html).not.toContain("Vercel");
  });

  it("posts one line per server with its thinnest city, and the way to more prices", () => {
    const message = buildCoverageMessage({ coverage: [{ region: "us", cities: cityCoverage(data) }, { region: "eu", cities: [{ city: "Lymhurst", percent: 90 }] }] });
    const json = JSON.stringify(message);
    expect(json).toContain("**Europe** · 90% average · thinnest: Lymhurst 90%");
    expect(json).toContain("**America** · 50% average · thinnest: Caerleon 25%");
    expect(json).toContain("albion-online-data.com");
    expect(message.attachments).toEqual([{ id: 0, filename: "coverage-card.png" }]);
  });
});

describe("data files", () => {
  it("fails on any missing file once no server is pending (Asia is live)", () => {
    expect(missingFileLevel("journals-asia.json")).toBe("fail");
    expect(missingFileLevel("bm-crafter-asia.json")).toBe("fail");
    expect(missingFileLevel("journals-eu.json")).toBe("fail");
    expect(missingFileLevel("bm-crafter-us.json")).toBe("fail");
  });
});

describe("auditSummary", () => {
  it("reads the counts and the affected packages from npm audit --json", () => {
    const audit = { metadata: { vulnerabilities: { moderate: 1, high: 0 } }, vulnerabilities: { vite: { name: "vite", severity: "moderate" } } };
    expect(auditSummary(audit)).toEqual({ critical: 0, high: 0, moderate: 1, low: 0, packages: ["vite (moderate)"] });
    expect(auditSummary({})).toEqual({ critical: 0, high: 0, moderate: 0, low: 0, packages: [] });
  });
});

describe("ago", () => {
  it("formats ages short", () => {
    expect(ago(30 * 1000)).toBe("1 min");
    expect(ago(5 * 36e5)).toBe("5 h");
    expect(ago(72 * 36e5)).toBe("3 d");
  });
});

describe("oldErrorPosts", () => {
  const now = Date.parse("2026-11-05T12:00:00Z");
  const post = (id, days, extra = {}) => ({ id, author: { id: "bot" }, timestamp: new Date(now - days * 24 * 36e5).toISOString(), ...extra });

  it("picks only the bot's own posts older than 30 days, never pinned ones", () => {
    const messages = [post("new", 2), post("old", 31), post("edge", 30), post("pinned", 40, { pinned: true }), post("human", 40, { author: { id: "king" } })];
    expect(oldErrorPosts(messages, "bot", now).map((m) => m.id)).toEqual(["old"]);
  });
});

describe("AODP throttle warnings", () => {
  const workflows = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../.github/workflows");

  it("picks the AODP warnings out of a run's annotations", () => {
    const notes = [
      { title: "AODP throttled", message: "AODP: 120 requests, 1 throttled (429), waited 9 s" },
      { title: "Node.js 20 actions are deprecated", message: "..." },
      { title: null, message: "x" }
    ];
    expect(aodpThrottles(notes)).toEqual(["AODP: 120 requests, 1 throttled (429), waited 9 s"]);
    expect(aodpThrottles([])).toEqual([]);
    expect(aodpThrottles(undefined)).toEqual([]);
  });

  it("watches every workflow that asks AODP, and only existing ones", () => {
    const files = readdirSync(workflows).filter((f) => f.endsWith(".yml"));
    for (const file of AODP_WORKFLOWS) expect(files).toContain(file);
    // a workflow running the C# sync or one of the AODP scripts must be in the list (an Asia job too)
    const asks = files.filter((f) => /dotnet run -- --run-once|refresh[-:](crafting-data|food-potion-data|journal-prices|raw-material-prices)|market-live\.mjs/.test(readFileSync(path.join(workflows, f), "utf8")));
    expect(asks.filter((f) => f !== "test-two-items.yml").sort()).toEqual([...AODP_WORKFLOWS].sort());
  });
});
