import { describe, expect, it } from "@effect/vitest";
import { chooseDashboard, movedBy } from "./choose.ts";

const pages = [
  { id: "main", isDefault: false },
  { id: "today", isDefault: true },
];

describe("chooseDashboard", () => {
  it("shows the asked dashboard, else the default", () => {
    expect(chooseDashboard(pages, "main")).toEqual({ dashboard: pages[0], missing: false });
    expect(chooseDashboard(pages)).toEqual({ dashboard: pages[1], missing: false });
  });

  it("falls back to the default and says so when the asked one is gone", () => {
    expect(chooseDashboard(pages, "gone")).toEqual({ dashboard: pages[1], missing: true });
  });
});

describe("movedBy", () => {
  it("moves one dashboard past its neighbour, and none past an end", () => {
    expect(movedBy(["a", "b", "c"], "c", -1)).toEqual(["a", "c", "b"]);
    expect(movedBy(["a", "b", "c"], "a", 1)).toEqual(["b", "a", "c"]);
    expect(movedBy(["a", "b"], "a", -1)).toEqual(["a", "b"]);
    expect(movedBy(["a", "b"], "b", 1)).toEqual(["a", "b"]);
  });
});
