import type { ReceiptOverview } from "@reeve/contract/catalog";
import { describe, expect, it } from "vitest";
import {
  attentionItems,
  categoryStack,
  coverageShare,
  topCategories,
  topStores,
} from "./overview.ts";

const format = (amount: number) => (amount / 100).toFixed(2);

describe("attentionItems", () => {
  const attention: ReceiptOverview["attention"] = {
    off: 2,
    offAmount: 340,
    noLines: 1,
    noPayment: 3,
    uncategorizedLines: 2,
    uncategorizedLineCount: 5,
    unapplied: 0,
    possibleDuplicates: 2,
    lineMismatch: 0,
    old: 4,
    oldDays: 30,
  };
  const items = attentionItems(attention, format);
  it("says how much is off and how many lines are left", () => {
    expect(items.find((each) => each.id === "off")?.open).toContain("3.40 off");
    expect(items.find((each) => each.id === "uncategorized")?.open).toContain("5 lines");
  });
  it("names the check each opens", () => {
    expect(items.map((each) => each.check)).toEqual([
      "off",
      "no_lines",
      "no_payment",
      "uncategorized_lines",
      "unapplied",
      "possible_duplicate",
      "line_mismatch",
      "old",
    ]);
  });
});

const store = (name: string, spent: number) => ({
  id: name,
  name,
  spent,
  previous: 0,
  receipts: 1,
  recorded: 0,
});

const category = (name: string, spent: number) => ({
  id: name,
  name,
  spent,
  previous: 0,
  lines: 1,
});

describe("the cards", () => {
  it("rank what was spent and leave out refunds on balance", () => {
    expect(topStores([store("a", 10), store("b", -5)]).map((each) => each.name)).toEqual(["a"]);
    expect(topCategories([category("x", 0), category("y", 3)]).map((each) => each.name)).toEqual([
      "y",
    ]);
  });
  it("gives coverage as a share, or none with nothing recorded", () => {
    expect(coverageShare({ recorded: 1000, covered: 250, unlinked: 0 })).toBe(25);
    expect(coverageShare({ recorded: 1000, covered: 2500, unlinked: 0 })).toBe(100);
    expect(coverageShare({ recorded: 0, covered: 0, unlinked: 0 })).toBeNull();
  });
});

const month = (name: string, parts: [string | null, number][]) => ({
  month: name,
  receipts: 1,
  spent: 0,
  average: 0,
  unfinished: 0,
  categories: parts.map(([id, spent]) => ({
    id,
    name: id === null ? "No item category" : id.toUpperCase(),
    spent,
  })),
});

describe("categoryStack", () => {
  it("keeps the largest five and folds the rest into Other", () => {
    const { legend, months } = categoryStack([
      month("2026-01", [
        ["a", 70],
        ["b", 60],
        ["c", 50],
        ["d", 40],
        ["e", 30],
        ["f", 20],
        ["g", 10],
      ]),
    ]);
    expect(legend.map((each) => each.name)).toEqual(["A", "B", "C", "D", "E", "Other"]);
    expect(months[0]?.parts.at(-1)).toMatchObject({ name: "Other", spent: 30 });
    expect(months[0]?.total).toBe(280);
  });
  it("names a category that is nowhere in the range's list", () => {
    const { legend } = categoryStack([month("2026-01", [["dairy", 70]])]);
    expect(legend[0]?.name).toBe("DAIRY");
  });
  it("keeps a category's slot from month to month, and draws no refund", () => {
    const { months } = categoryStack([
      month("2026-01", [
        ["a", 100],
        ["b", 10],
      ]),
      month("2026-02", [
        ["b", 20],
        ["a", -5],
      ]),
    ]);
    expect(months[1]?.parts).toEqual([{ key: "b", name: "B", slot: 1, spent: 20 }]);
    expect(months[0]?.parts.map((each) => each.slot)).toEqual([0, 1]);
  });
});
