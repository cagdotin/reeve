import type { CustomReportResult } from "@reeve/contract/catalog";
import { assert, describe, it } from "@effect/vitest";
import { customRows, shownColumns, signedAmount, totalsRow } from "./custom-table.ts";

const totals = { totalAssets: 10, totalDebts: -30, netAssets: 4, netDebts: 6, totalTotals: -20 };

const group = (id: string, name: string) => ({
  ...totals,
  id,
  name,
  uncategorizedId: null,
  intervals: [],
});

const interval = {
  ...totals,
  date: "2026-01",
  change: 0,
  intervalStartDate: "2026-01-01",
  intervalEndDate: "2026-01-31",
  stacked: {},
};

const report: CustomReportResult = {
  ...totals,
  start: "2026-01-01",
  end: "2026-01-31",
  groups: [group("", "Uncategorized")],
  intervals: [interval],
  groupedData: [{ ...group("g", "Living"), categories: [group("c", "Food")] }],
};

const shown = (mode: "total" | "time", balanceType: "Net" | "Payment") => {
  const { intervals, split } = shownColumns(report, { mode, balanceType, groupBy: "Payee" });

  return [intervals.length, split];
};

describe("a custom report's table", () => {
  it("shows money out below zero and money in above", () => {
    assert.strictEqual(signedAmount(totals, "Payment"), -30);
    assert.strictEqual(signedAmount(totals, "Net Payment"), -6);
    assert.strictEqual(signedAmount(totals, "Deposit"), 10);
    assert.strictEqual(signedAmount(totals, "Net"), -20);
  });

  it("nests categories under their groups, and lists other splits flat", () => {
    const named = (groupBy: Parameters<typeof customRows>[1]) =>
      customRows(report, groupBy).map(({ name, nested }) => [name, nested]);

    assert.deepStrictEqual(named("Category"), [
      ["Living", false],
      ["Food", true],
    ]);
    assert.deepStrictEqual(named("Payee"), [["Uncategorized", true]]);
    assert.deepStrictEqual(named("Interval"), [["Jan 26", true]]);
    assert.strictEqual(totalsRow(report, "Payee").totals.totalDebts, -30);
  });

  it("has a column for each interval over time, or both directions of a net total", () => {
    assert.deepStrictEqual(shown("total", "Net"), [0, true]);
    assert.deepStrictEqual(shown("total", "Payment"), [0, false]);
    assert.deepStrictEqual(shown("time", "Net"), [1, false]);
  });
});
