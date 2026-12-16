import { describe, expect, it } from "vitest";
import { AODP_LIMITS, AodpStop, createAodpClient, packIds, STRIKES, waitAfter429 } from "../_lib/aodpClient.js";

const T0 = Date.parse("2026-12-16T12:00:00Z");
const headers = (map = {}) => ({ get: (name) => map[name.toLowerCase()] ?? null });
const ok = (body = []) => ({ ok: true, status: 200, headers: headers(), json: async () => body });
const throttled = (map = {}) => ({ ok: false, status: 429, headers: headers(map), json: async () => null });

/** A client on a fake clock: sleeping moves the clock, every request's time is kept. */
function fakeClient(answer = () => ok(), opts = {}) {
  let clock = T0;
  const times = [];
  const logs = [];
  const client = createAodpClient({
    now: () => clock,
    sleep: async (ms) => {
      clock += ms;
    },
    log: (line) => logs.push(line),
    fetchImpl: async (url, init) => {
      times.push(clock);
      return answer(times.length, url, init);
    },
    ...opts
  });
  return { client, times, logs, clock: () => clock };
}

/** Most requests in any window of `ms` that starts at a request. */
function busiest(times, ms) {
  let most = 0;
  for (let i = 0; i < times.length; i++) most = Math.max(most, times.filter((t) => t >= times[i] && t < times[i] + ms).length);
  return most;
}

describe("aodp client limiter", () => {
  it("never sends more than the limits allow, over a long job", async () => {
    const { client, times } = fakeClient();
    for (let i = 0; i < 700; i++) await client.getJson(`https://europe.albion-online-data.com/x/${i}`);
    expect(times).toHaveLength(700);
    expect(busiest(times, 60_000)).toBeLessThanOrEqual(AODP_LIMITS.perMinute);
    expect(busiest(times, 300_000)).toBeLessThanOrEqual(AODP_LIMITS.perFiveMinutes);
    for (let i = 1; i < times.length; i++) expect(times[i] - times[i - 1]).toBeGreaterThanOrEqual(AODP_LIMITS.minGapMs);
    // the limits are 20% below AODP's own (100 a minute, 300 in 5 minutes)
    expect(AODP_LIMITS.perMinute).toBeLessThanOrEqual(80);
    expect(AODP_LIMITS.perFiveMinutes).toBeLessThanOrEqual(250);
  });

  it("keeps the limits when calls run side by side", async () => {
    const { client, times } = fakeClient();
    await Promise.all(Array.from({ length: 300 }, (_, i) => client.getJson(`u${i}`)));
    expect(times).toHaveLength(300);
    expect(busiest(times, 60_000)).toBeLessThanOrEqual(AODP_LIMITS.perMinute);
    expect(busiest(times, 300_000)).toBeLessThanOrEqual(AODP_LIMITS.perFiveMinutes);
  });

  it("sends gzip and our User-Agent", async () => {
    let seen;
    const { client } = fakeClient((n, url, init) => ((seen = init.headers), ok()));
    await client.getJson("u");
    expect(seen["Accept-Encoding"]).toMatch(/gzip/);
    expect(seen["User-Agent"]).toMatch(/BlackmarketReader/);
  });
});

describe("aodp client on 429", () => {
  it("asks again only after RateLimit-Reset, never earlier", async () => {
    const reset = T0 / 1000 + 40; // 40 s from now
    const { client, times, logs } = fakeClient((n) => (n === 1 ? throttled({ "ratelimit-reset": String(reset) }) : ok([1])));
    expect(await client.getJson("u")).toEqual([1]);
    expect(times).toHaveLength(2);
    expect(times[1]).toBeGreaterThanOrEqual(reset * 1000);
    expect(client.stats.throttled).toBe(1);
    expect(logs.join("\n")).toMatch(/waiting \d+ s/);
  });

  it("holds back every other call while it waits", async () => {
    const reset = T0 / 1000 + 30;
    const { client, times } = fakeClient((n) => (n === 1 ? throttled({ "ratelimit-reset": String(reset) }) : ok()));
    await Promise.all([client.getJson("a"), client.getJson("b"), client.getJson("c")]);
    expect(times.slice(1).every((t) => t >= reset * 1000)).toBe(true);
  });

  it(`stops after ${STRIKES} 429s in a row and asks nothing more`, async () => {
    const { client, times } = fakeClient(() => throttled({ "retry-after": "5" }));
    await expect(client.getJson("u")).rejects.toBeInstanceOf(AodpStop);
    expect(times).toHaveLength(STRIKES);
    await expect(client.getJson("next")).rejects.toBeInstanceOf(AodpStop);
    expect(times).toHaveLength(STRIKES);
  });

  it("a success in between starts the count again", async () => {
    // 429, ok, 429, ok, 429, ok: never three in a row
    const { client } = fakeClient((n) => (n % 2 ? throttled({ "retry-after": "1" }) : ok()));
    for (let i = 0; i < 3; i++) await client.getJson(`u${i}`);
    expect(client.stats.throttled).toBe(3);
  });

  it("stops instead of waiting longer than maxWaitMs", async () => {
    const { client, times } = fakeClient(() => throttled({ "ratelimit-reset": String(T0 / 1000 + 3600) }));
    await expect(client.getJson("u")).rejects.toThrow(/stopped/);
    expect(times).toHaveLength(1);
  });

  it("strikes 1: gives up at the first 429 (the price alerts in a Vercel function)", async () => {
    const { client, times } = fakeClient(() => throttled(), { strikes: 1 });
    await expect(client.getJson("u")).rejects.toBeInstanceOf(AodpStop);
    expect(times).toHaveLength(1);
  });

  it("reports the throttles, with a GitHub warning", async () => {
    const { client, logs } = fakeClient((n) => (n === 1 ? throttled({ "retry-after": "1" }) : ok()));
    await client.getJson("u");
    client.report({ GITHUB_ACTIONS: "true" });
    expect(logs.at(-2)).toMatch(/^AODP: 2 requests, 1 throttled \(429\), waited \d+ s$/);
    expect(logs.at(-1)).toMatch(/^::warning title=AODP throttled::/);
  });

  it("no warning without throttles", async () => {
    const { client, logs } = fakeClient();
    await client.getJson("u");
    client.report({ GITHUB_ACTIONS: "true" });
    expect(logs.some((l) => l.startsWith("::warning"))).toBe(false);
  });
});

describe("aodp client on other failures", () => {
  it("retries a 5xx and then fails with the status", async () => {
    const { client, times } = fakeClient(() => ({ ok: false, status: 503, headers: headers(), json: async () => null }));
    await expect(client.getJson("u")).rejects.toThrow(/AODP 503/);
    expect(times).toHaveLength(3);
  });

  it("fails at once on a 4xx other than 429", async () => {
    const { client, times } = fakeClient(() => ({ ok: false, status: 404, headers: headers(), json: async () => null }));
    await expect(client.getJson("u")).rejects.toThrow(/AODP 404/);
    expect(times).toHaveLength(1);
  });

  it("retries network errors", async () => {
    const { client, times } = fakeClient((n) => {
      if (n === 1) throw new Error("socket hang up");
      return ok([2]);
    });
    expect(await client.getJson("u")).toEqual([2]);
    expect(times).toHaveLength(2);
  });
});

describe("waitAfter429", () => {
  it("reads RateLimit-Reset as Unix seconds or as seconds from now, then Retry-After", () => {
    expect(waitAfter429(headers({ "ratelimit-reset": String(T0 / 1000 + 10) }), T0)).toBe(12_000);
    expect(waitAfter429(headers({ "ratelimit-reset": "10" }), T0)).toBe(12_000);
    expect(waitAfter429(headers({ "retry-after": "7" }), T0)).toBe(9_000);
    expect(waitAfter429(headers(), T0)).toBe(62_000);
    expect(waitAfter429(undefined, T0)).toBe(62_000);
    // a reset in the past still waits the margin
    expect(waitAfter429(headers({ "ratelimit-reset": String(T0 / 1000 - 5) }), T0)).toBe(2_000);
  });
});

describe("packIds", () => {
  const urlFor = (ids) => `https://europe.albion-online-data.com/api/v2/stats/prices/${ids.map(encodeURIComponent).join(",")}.json?locations=Lymhurst`;
  it("fills each request up to the length limit, keeps every id once and in order", () => {
    const ids = Array.from({ length: 500 }, (_, i) => `T${4 + (i % 5)}_2H_DUALSWORD_${i}@${i % 4}`);
    const groups = packIds(ids, urlFor);
    expect(groups.flat()).toEqual(ids);
    for (const g of groups) expect(urlFor(g).length).toBeLessThanOrEqual(3800);
    // full groups: adding the next id would cross the limit
    for (let i = 0; i < groups.length - 1; i++) expect(urlFor([...groups[i], groups[i + 1][0]]).length).toBeGreaterThan(3800);
  });
  it("handles no ids and a single huge id", () => {
    expect(packIds([], urlFor)).toEqual([]);
    expect(packIds(["X".repeat(5000)], urlFor)).toEqual([["X".repeat(5000)]]);
  });
});
