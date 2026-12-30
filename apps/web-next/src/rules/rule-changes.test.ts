import { describe, expect, it } from "@effect/vitest";
import { changeText } from "./rule-changes.ts";

const format = (amount: number) => (amount / 100).toFixed(2);

describe("what a rule changed", () => {
  it("reads from and to, with money and marks in words", () => {
    const holds = true;

    expect(changeText({ field: "category", from: null, to: "Food", holds }, format)).toBe(
      "Category: none → Food",
    );
    expect(changeText({ field: "amount", from: -1000, to: -2050, holds }, format)).toBe(
      "Amount: -10.00 → -20.50",
    );
    expect(changeText({ field: "cleared", from: false, to: true, holds }, format)).toBe(
      "Cleared: not cleared → cleared",
    );
    expect(changeText({ field: "split", from: null, to: null, holds }, format)).toBe(
      "Split into lines",
    );
  });
});
