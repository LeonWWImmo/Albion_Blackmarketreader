import { describe, expect, it } from "vitest";
// @ts-expect-error plain JS module
import { afterQuiet, repeats, rounds, together } from "./core/due.js";

const at = (h: number, m = 0, day = 28) => new Date(2026, 11, day, h, m).getTime();

describe("quiet hours", () => {
  it("move a message to their end, over midnight too", () => {
    expect(afterQuiet(at(23, 30), 23, 8)).toBe(at(8, 0, 29));
    expect(afterQuiet(at(2, 10), 23, 8)).toBe(at(8));
    expect(afterQuiet(at(8), 23, 8)).toBe(at(8));
    expect(afterQuiet(at(22, 59), 23, 8)).toBe(at(22, 59));
  });
  it("work inside a day, and not at all when they start and end at the same hour", () => {
    expect(afterQuiet(at(10, 5), 9, 17)).toBe(at(17));
    expect(afterQuiet(at(18), 9, 17)).toBe(at(18));
    expect(afterQuiet(at(5), 5, 5)).toBe(at(5));
  });
});

describe("one message for one round", () => {
  it("waits until everything planted within 15 minutes is ready", () => {
    const list = [
      { at: at(12, 10), name: "Carrots", img: "b" },
      { at: at(12), name: "Carrots", img: "a" },
      { at: at(12, 14), name: "Chickens", img: "c" },
      { at: at(12, 20), name: "Wheat", img: "d" }
    ];
    expect(together(list)).toEqual([
      { at: at(12, 14), img: "a", what: ["2x Carrots", "Chickens"] },
      { at: at(12, 20), img: "d", what: ["Wheat"] }
    ]);
    expect(together([])).toEqual([]);
  });
});

describe("a message nobody answered", () => {
  it("comes again after 30 minutes, 1 and 2 hours, but not in the quiet hours", () => {
    const e = { at: at(21, 30), city: "Lymhurst" };
    expect(repeats(e, null).map((x: { at: number; again: number }) => [x.at, x.again])).toEqual([[at(22), 1], [at(22, 30), 2], [at(23, 30), 3]]);
    expect(repeats(e, { from: 23, to: 8 })).toHaveLength(2);
  });
});

describe("the timers of an island", () => {
  it("put the same thing of one round on one line: ready, running, without a timer", () => {
    const spot = (key: string, name: string, time: number | null) => ({ key, name, img: name[0], h: 22, at: time });
    const list = [spot("farm0", "Carrots", at(12, 10)), spot("farm1", "Carrots", at(12)), spot("farm2", "Carrots", at(18)), spot("farm3", "Wheat", at(9)), spot("farm4", "Wheat", null), spot("farm5", "Wheat", null)];
    const { ready, running, idle } = rounds(list, at(10));
    expect(ready.map((g: any) => [g.name, g.keys])).toEqual([["Wheat", ["farm3"]]]);
    expect(running.map((g: any) => [g.name, g.keys, g.at])).toEqual([["Carrots", ["farm1", "farm0"], at(12, 10)], ["Carrots", ["farm2"], at(18)]]);
    expect(idle).toEqual([{ name: "Wheat", img: "W", keys: ["farm4", "farm5"], at: 0, h: 22 }]);
  });
});
