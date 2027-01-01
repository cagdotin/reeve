import { describe, expect, it } from "@effect/vitest";
import { mergeKeepsBothCopies, writeOf } from "./properties/rules.ts";
import type { Posting } from "./properties/rules.ts";

const line = (transaction: string, account: string, category: string | null): Posting => ({
  id: `${transaction} ${account} ${category}`,
  transaction,
  account,
  amount: account === "checking" ? -600 : 300,
  cleared: 0,
  category,
  type: "asset",
  system: null,
  onBudget: account === "checking" ? 1 : 0,
});

const copy = (transaction: string, ...categories: (string | null)[]) => [
  line(transaction, "checking", null),
  ...categories.map((category) => line(transaction, "savings", category)),
];

const merge =
  (dropped: string | null, ...found: (string | null)[]) =>
  () => {
    mergeKeepsBothCopies(
      [...copy("keep", null, "food"), ...copy("drop", "food", dropped)],
      copy("keep", ...found),
      writeOf("merge_transactions", { keep: "keep", drop: "drop" }),
    );
  };

describe("the merge property on two lines alike", () => {
  it("refuses a category counted twice", () => {
    expect(merge(null, "food", "food")).toThrow("Rule 12");
    expect(merge("bills", "food", "food")).toThrow("Rule 12");
  });

  it("refuses a category lost", () => {
    expect(merge("bills", null, "food")).toThrow("Rule 12");
  });

  it("accepts each category once, on either line", () => {
    expect(merge(null, null, "food")).not.toThrow();
    expect(merge("bills", "bills", "food")).not.toThrow();
    expect(merge("bills", "food", "bills")).not.toThrow();
  });
});
