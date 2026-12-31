import type { CustomReportResult } from "@reeve/contract/catalog";
import { assert, describe, it } from "@effect/vitest";
import { Schema } from "effect";
import { amountOf, donutParts, largestRows, timeSeries } from "./custom.ts";

const totals = { totalAssets: 10, totalDebts: -30, netAssets: 4, netDebts: -6, totalTotals: -20 };

const Rows = Schema.Array(Schema.Int.check(Schema.isBetween({ minimum: -50, maximum: 900 })));

const rowsOf = (values: typeof Rows.Type) =>
  values.map((value, index) => ({ key: `k${index}`, name: `Row ${index}`, value }));

describe("a custom report", () => {
  it("shows money out as a positive amount", () => {
    assert.strictEqual(amountOf(totals, "Payment"), 30);
    assert.strictEqual(amountOf(totals, "Net Payment"), 6);
    assert.strictEqual(amountOf(totals, "Net"), -20);
  });

  it.prop("folds a donut's small parts without losing money", [Rows], ([values]) => {
    const parts = donutParts(rowsOf(values));
    const positive = values.filter((value) => value > 0);

    assert.isAtMost(parts.length, 8);

    assert.strictEqual(
      parts.reduce((sum, { value }) => sum + value, 0),
      positive.reduce((sum, value) => sum + value, 0),
    );
  });

  it("lists the largest first, whatever their sign", () => {
    assert.deepStrictEqual(
      largestRows(rowsOf([1, -50, 3, 4, 5, 6, 7])).map(({ value }) => value),
      [-50, 7, 6, 5, 4, 3],
    );
  });

  it("sums a group over time by its id, or its name when it has none", () => {
    const interval = (date: string, food: number) => ({
      ...totals,
      date,
      change: 0,
      intervalStartDate: `${date}-01`,
      intervalEndDate: `${date}-28`,
      stacked: { food, Uncategorized: 1 },
    });

    const group = (id: string, name: string) => ({
      ...totals,
      id,
      name,
      uncategorizedId: null,
      intervals: [],
    });

    const report: CustomReportResult = {
      ...totals,
      start: "2026-01-01",
      end: "2026-02-28",
      groups: [group("food", "Food"), group("", "Uncategorized")],
      groupedData: [],
      intervals: [interval("2026-01", 5), interval("2026-02", 6)],
    };

    assert.deepStrictEqual(
      timeSeries(report, "Payment").map(({ values }) => values),
      [
        [5, 6],
        [1, 1],
      ],
    );
  });
});
