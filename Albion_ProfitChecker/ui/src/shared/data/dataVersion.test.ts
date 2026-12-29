import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";

const FILE = "/data/materials-eu.json";
let shown: () => void = () => undefined;
let page: { visibilityState: string; addEventListener: (type: string, run: () => void) => void };

/** A fresh copy of the module with the versions the page's HTML brought. */
async function open(versions?: Record<string, string>) {
  vi.resetModules();
  page = { visibilityState: "visible", addEventListener: (_, run) => (shown = run) };
  vi.stubGlobal("document", page);
  vi.stubGlobal("window", { __data: versions, addEventListener: () => undefined, setInterval: () => 0 });
  // React's hook is replaced: only the store behind it is tested
  const store: { subscribe?: (tell: () => void) => () => void; read?: () => string } = {};
  vi.doMock("react", () => ({
    useSyncExternalStore: (subscribe: (tell: () => void) => () => void, read: () => string) => {
      Object.assign(store, { subscribe, read });
      return read();
    }
  }));
  return { ...(await import("./dataVersion")), store };
}

describe("dataVersion", () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.doUnmock("react");
  });

  it("asks for a file by its version, without one as it is", async () => {
    const { dataUrl } = await open({ "data/materials-eu.json": "aa11" });
    expect(dataUrl(FILE)).toBe(`${FILE}?v=aa11`);
    expect(dataUrl("/data/recipes-food.json")).toBe("/data/recipes-food.json");
    expect((await open()).dataUrl(FILE)).toBe(FILE);
  });

  it("looks again when the player comes back, and tells only about newer files", async () => {
    const { dataUrl, useDataVersion, store, ON_RETURN_MS } = await open({ "data/materials-eu.json": "aa11" });
    const answers = [{ "data/materials-eu.json": "aa11" }, { "data/materials-eu.json": "bb22" }];
    const asked = vi.fn(async () => ({ ok: true, json: async () => answers.shift() }));
    vi.stubGlobal("fetch", asked);
    const tell = vi.fn();
    expect(useDataVersion(FILE)).toBe("aa11");
    store.subscribe!(tell);

    shown();
    expect(asked).not.toHaveBeenCalled(); // just loaded
    vi.advanceTimersByTime(ON_RETURN_MS + 1);
    page.visibilityState = "hidden";
    shown();
    expect(asked).not.toHaveBeenCalled(); // nobody looks
    page.visibilityState = "visible";
    shown();
    await vi.advanceTimersByTimeAsync(ON_RETURN_MS + 1);
    expect(asked).toHaveBeenCalledTimes(1);
    expect(tell).not.toHaveBeenCalled(); // the same files
    shown();
    await vi.advanceTimersByTimeAsync(1);
    expect(tell).toHaveBeenCalledTimes(1);
    expect(store.read!()).toBe("bb22");
    expect(dataUrl(FILE)).toBe(`${FILE}?v=bb22`);
  });

  it("keeps what it has when the look fails, and tries again", async () => {
    const { useDataVersion, store, ON_RETURN_MS } = await open({ "data/materials-eu.json": "aa11" });
    const asked = vi.fn(async () => {
      throw new Error("offline");
    });
    vi.stubGlobal("fetch", asked);
    useDataVersion(FILE);
    store.subscribe!(() => undefined);
    vi.advanceTimersByTime(ON_RETURN_MS + 1);
    shown();
    await vi.advanceTimersByTimeAsync(1);
    shown();
    await vi.advanceTimersByTimeAsync(1);
    expect(asked).toHaveBeenCalledTimes(2);
    expect(store.read!()).toBe("aa11");
  });

  it("files asked for by version may stay in the browser, the list of versions may not", () => {
    const { headers } = JSON.parse(readFileSync("vercel.json", "utf8"));
    const rule = (test: (h: { source: string; has?: unknown }) => boolean) => headers.find(test).headers[0].value;
    expect(rule((h) => Boolean(h.has))).toMatch(/immutable/);
    expect(rule((h) => h.source === "/data/versions.json")).toBe("public, max-age=0, must-revalidate");
  });
});
