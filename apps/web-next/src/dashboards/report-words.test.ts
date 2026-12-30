import { describe, expect, it } from "@effect/vitest";
import { book } from "#testing/fixtures";
import { crossoverWords, spendingWords } from "./report-words.ts";

describe("a report widget's words", () => {
  it("compare two months' spending", () => {
    expect([42_400, -100, 0].map((difference) => spendingWords(book, difference))).toEqual([
      "Spent 424.00 more",
      "Spent 1.00 less",
      "Spent the same",
    ]);
  });

  it("say when investments cover spending, or that they do not", () => {
    expect(crossoverWords({ crossoverMonth: "2027-05", yearsToRetire: 0.34 })).toEqual({
      away: "0.3 years to go",
      month: "Crossover 2027-05",
    });
    expect(crossoverWords({ crossoverMonth: null, yearsToRetire: null })).toEqual({
      away: "—",
      month: "No crossover in the projection",
    });
  });
});
