// @effect-diagnostics globalDate:off -- the plugin holds no Effect runtime.
import { describe, expect, it } from "vitest";
import { periodOf } from "./periods.ts";

describe("the period a review belongs to", () => {
  it.each([
    [new Date(2026, 11, 28), "2026-W53"],
    [new Date(2027, 0, 3, 23, 59), "2026-W53"],
    [new Date(2027, 0, 4), "2027-W01"],
    [new Date(2027, 11, 31), "2027-W52"],
    [new Date(2029, 11, 31), "2030-W01"],
  ])("counts the week of %s as %s, from Monday", (day, week) => {
    expect(periodOf("weekly", day)).toBe(week);
  });

  it("counts months by the calendar", () => {
    expect(periodOf("monthly", new Date(2027, 0, 31, 23, 59))).toBe("2027-01");
    expect(periodOf("monthly", new Date(2027, 1, 1))).toBe("2027-02");
  });
});
