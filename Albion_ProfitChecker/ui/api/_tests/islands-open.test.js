import { afterEach, describe, expect, it, vi } from "vitest";
import { ISLANDS_OPEN, islandsAsleep } from "../_lib/islandsOpen.js";

afterEach(() => vi.unstubAllEnvs());

/** What a function writes to its answer. */
function answer() {
  const res = { statusCode: 0, headers: {}, body: "", setHeader: (k, v) => void (res.headers[k] = v), getHeader: (k) => res.headers[k], end: (b) => void (res.body = String(b ?? "")) };
  return res;
}

describe("Islands before its launch", () => {
  it("sleeps only on the live site", () => {
    expect(islandsAsleep({ VERCEL_ENV: "production" })).toBe(!ISLANDS_OPEN);
    expect(islandsAsleep({ VERCEL_ENV: "preview" })).toBe(false);
    expect(islandsAsleep({})).toBe(false);
  });

  it("its two jobs do nothing there, and still ask for the secret elsewhere", async () => {
    const { default: handler } = await import("../islands.js");
    for (const action of ["remind-run", "kills-run"]) {
      const run = async () => {
        const res = answer();
        await handler({ method: "GET", headers: {}, query: { action } }, res);
        return res;
      };
      vi.stubEnv("VERCEL_ENV", "production");
      if (!ISLANDS_OPEN) expect((await run()).body).toContain("skipped");
      vi.stubEnv("VERCEL_ENV", "preview");
      expect((await run()).statusCode).toBeGreaterThanOrEqual(400);
    }
  });
});
