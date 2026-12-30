import type { SpendingReport } from "@reeve/contract/catalog";
import { currentMonth } from "@reeve/contract/rules";
import { assert, describe, it } from "@effect/vitest";
import { averageKey, AVERAGES, comparisonDay, spendingDays, spendingFigures } from "./spending.ts";

const days = Array.from({ length: 31 }, (_, index) => ({
  day: String(index + 1).padStart(2, "0"),
  months: {},
  average: -(index + 1) * 90,
  compare: index < 30 ? -(index + 1) * 100 : null,
  compareTo: -(index + 1) * 80,
  budget: -(index + 1) * 70,
}));

const report: SpendingReport = {
  start: "2026-01-01",
  end: "2026-02-28",
  compare: "2026-02",
  compareTo: "2026-01",
  averageRange: { startMonth: null, endMonth: null, months: [] },
  days,
  categories: [],
  totalAssets: 0,
  totalDebts: 0,
  totalTotals: 0,
};

describe("comparing a month's spending", () => {
  it("compares both months at the 28th, so their lengths do not matter", () => {
    assert.strictEqual(comparisonDay(report), 28);

    assert.deepStrictEqual(spendingFigures(report, "single-month"), {
      compare: 2800,
      other: 2240,
      difference: 560,
    });

    assert.strictEqual(spendingFigures(report, "average").other, 2520);
    assert.strictEqual(spendingFigures(report, "budget").other, 1960);
  });

  it("stops this month at today", () => {
    assert.isAtMost(comparisonDay({ compare: currentMonth() }), 28);
  });

  it("leaves days still to come empty", () => {
    assert.isNull(spendingDays(report, "average").at(-1)?.compare);
  });

  it("finds the average picked by its key", () => {
    for (const { range, value } of AVERAGES) {
      assert.strictEqual(averageKey(range), value);
    }
  });
});
