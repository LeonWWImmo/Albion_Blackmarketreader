import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Region } from "../types";
import { RegionService } from "./regionService";

// The test environment is "node": a window that only keeps its listeners, and a localStorage.
let storageListeners: Array<(event: StorageEvent) => void> = [];

beforeEach(() => {
  storageListeners = [];
  const store = new Map<string, string>();
  vi.stubGlobal("localStorage", {
    getItem: (k: string) => (store.has(k) ? store.get(k)! : null),
    setItem: (k: string, v: string) => void store.set(k, String(v)),
    removeItem: (k: string) => void store.delete(k)
  });
  vi.stubGlobal("window", {
    addEventListener: (type: string, fn: (event: StorageEvent) => void) => {
      if (type === "storage") storageListeners.push(fn);
    },
    removeEventListener: () => undefined
  });
});

afterEach(() => {
  vi.unstubAllGlobals();
});

const storageEvent = (newValue: string | null) => storageListeners.forEach((fn) => fn({ key: "region", newValue } as StorageEvent));

describe("RegionService", () => {
  it("keeps a stored Asia", () => {
    localStorage.setItem("region", "asia");
    expect(new RegionService("eu").getRegion()).toBe("asia");
  });

  it("falls back to its default for a stored value that is no server", () => {
    localStorage.setItem("region", "mars");
    expect(new RegionService("us").getRegion()).toBe("us");
  });

  it("switches to Asia and stores it", () => {
    const service = new RegionService("eu");
    const seen: Region[] = [];
    service.subscribe((next) => seen.push(next));
    service.setRegion("asia");
    expect(service.getRegion()).toBe("asia");
    expect(localStorage.getItem("region")).toBe("asia");
    expect(seen).toEqual(["eu", "asia"]);
  });

  it("ignores a value that is no server instead of turning it into one", () => {
    const service = new RegionService("us");
    service.setRegion("asia");
    service.setRegion("mars" as Region);
    expect(service.getRegion()).toBe("asia");
    expect(localStorage.getItem("region")).toBe("asia");
  });

  it("follows Asia from another tab and ignores garbage", () => {
    const service = new RegionService("eu");
    storageEvent("asia");
    expect(service.getRegion()).toBe("asia");
    storageEvent("mars");
    expect(service.getRegion()).toBe("asia");
  });
});
