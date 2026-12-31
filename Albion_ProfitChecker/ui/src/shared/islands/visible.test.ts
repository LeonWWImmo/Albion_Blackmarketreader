import { afterEach, describe, expect, it, vi } from "vitest";

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.resetModules();
});

async function visit(path: string, store = new Map<string, string>()) {
  vi.stubEnv("DEV", false);
  const url = new URL(path, "https://blackmarketreader.com");
  vi.stubGlobal("location", { pathname: url.pathname, search: url.search });
  vi.stubGlobal("localStorage", { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => store.set(k, v), removeItem: (k: string) => store.delete(k) });
  const { islandsVisible, ISLANDS_OPEN } = await import("./visible");
  const { toolTabs } = await import("@shared/ui/toolTabs");
  return { open: ISLANDS_OPEN, seen: islandsVisible(), tabs: toolTabs(), store };
}

describe("Islands before its launch", () => {
  it("is in no menu, and nothing else is named after it", async () => {
    const { open, seen, tabs } = await visit("/guild");
    if (open) return; // launched
    expect(seen).toBe(false);
    expect(tabs.some((t) => t.to === "/islands")).toBe(false);
    expect(tabs.find((t) => t.to === "/guild")?.group).toBe("Guild");
  });
  it("shows with the preview link, stays, and goes again", async () => {
    const { seen, tabs, store } = await visit("/islands?preview=1");
    expect(seen).toBe(true);
    expect(tabs.find((t) => t.to === "/islands")?.group).toBe("Island & guild");
    vi.resetModules();
    expect((await visit("/", store)).seen).toBe(true);
    vi.resetModules();
    expect((await visit("/islands?preview=0", store)).open || !store.size).toBe(true);
  });
});
