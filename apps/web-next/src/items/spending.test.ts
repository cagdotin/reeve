import { describe, expect, it } from "@effect/vitest";
import { frameDays, groupWords, largestFirst, shareText } from "./spending.ts";

const group = (name: string, amount: number) => ({ id: name, name, amount, lines: 1 });

describe("frameDays", () => {
  it("runs from the first day of the first month to the last of the last", () => {
    expect(frameDays({ start: "2023-12", end: "2024-02", mode: "static" })).toEqual({
      from: "2023-12-01",
      to: "2024-02-29",
    });
  });
});

describe("the table", () => {
  it("puts the largest first and gives each its share", () => {
    const ranked = largestFirst([group("a", 250), group("b", 750), group("c", -100)]);

    expect(ranked.map(({ name }) => name)).toEqual(["b", "a", "c"]);
    expect(shareText(250, 1000)).toBe("25.0%");
    expect(shareText(0, 0)).toBe("—");
  });
  it("names what it groups by", () => {
    expect(groupWords("store")).toMatchObject({ label: "Store", plural: "Stores" });
  });
});
