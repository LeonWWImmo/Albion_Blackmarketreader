import { beforeEach, describe, expect, it, vi } from "vitest";
import { NOTE_KEY, signOutPush } from "./pushDevice";

const kept = new Map<string, string>();
const log: string[] = [];
const device = { endpoint: "https://push/x", toJSON: () => ({ endpoint: "https://push/x", keys: {} }), unsubscribe: async () => void log.push("unsubscribed") };
const token = async () => "t";

beforeEach(() => {
  kept.clear();
  log.length = 0;
  vi.stubGlobal("localStorage", { getItem: (k: string) => kept.get(k) ?? null, removeItem: (k: string) => void kept.delete(k) });
  vi.stubGlobal("navigator", { serviceWorker: { getRegistration: async () => ({ pushManager: { getSubscription: async () => device } }) } });
  vi.stubGlobal("fetch", async (_: string, { body }: { body: string }) => void log.push(JSON.parse(body).off ? "server: off" : "server: on"));
});

describe("signing out", () => {
  it("ends the messages on this browser, on the server first", async () => {
    kept.set(NOTE_KEY, "push|ann|2026-12-29");
    await signOutPush(token, async () => void log.push("out"));
    expect(log).toEqual(["server: off", "out", "unsubscribed"]);
    expect(kept.size).toBe(0);
  });
  it("keeps them when the player could not be signed out", async () => {
    kept.set(NOTE_KEY, "push|ann|2026-12-29");
    await expect(signOutPush(token, () => Promise.reject(new Error("offline")))).rejects.toThrow("offline");
    expect(log).toEqual(["server: off", "server: on"]);
    expect(kept.size).toBe(1);
  });
  it("is only that without messages", async () => {
    await signOutPush(token, async () => void log.push("out"));
    expect(log).toEqual(["out"]);
  });
});
