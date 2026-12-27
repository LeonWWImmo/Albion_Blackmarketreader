import { describe, expect, it } from "vitest";
// @ts-expect-error plain JS module
import { afterQuiet, together } from "./core/due.js";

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
