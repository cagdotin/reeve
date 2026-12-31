import { describe, expect, it } from "vitest";
import { parseAmount } from "../src/rules.ts";

describe("an amount as typed", () => {
  it("reads the book's separators", () => {
    expect(parseAmount("1.234,56", { numberFormat: "dot-comma", hideFraction: false })).toBe(
      123_456,
    );
  });

  it("works out a sum, multiplying first", () => {
    expect(parseAmount("1+2*3-4")).toBe(300);
  });
});
