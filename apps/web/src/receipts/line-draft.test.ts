import type { ReceiptLine } from "@reeve/contract/catalog";
import { describe, expect, it } from "vitest";
import { book } from "#testing/fixtures";
import {
  draftMismatch,
  isLineEdited,
  lineChanges,
  lineDraftOf,
  lineProblem,
  withFigure,
} from "./line-draft.ts";

const line: ReceiptLine = {
  id: "l1",
  receiptId: "r1",
  position: 1,
  text: "MILCH 1L",
  code: null,
  quantity: 2,
  unit: null,
  unitPrice: 150,
  lineTotal: 300,
  computedTotal: 300,
  packSize: null,
  productId: null,
  product: null,
  itemCategoryId: null,
  effectiveItemCategoryId: null,
  budgetCategoryId: null,
  effectiveBudgetCategoryId: null,
  effectiveBudgetCategory: null,
  notes: null,
};

const opened = lineDraftOf(book, line);

describe("a line's draft", () => {
  it("opens as the line is, with nothing to save", () => {
    expect(opened).toMatchObject({ quantity: "2", price: "1.50", total: "3.00" });
    expect(isLineEdited(opened, opened)).toBe(false);
    expect(lineChanges(book, opened, opened)).toEqual({});
  });
  it("computes the total as the quantity or the price is typed", () => {
    expect(withFigure(book, opened, { quantity: "3" }).total).toBe("4.50");
    expect(withFigure(book, opened, { price: "0.99" }).total).toBe("1.98");
    expect(withFigure(book, opened, { price: "" }).total, "no price, no sum").toBe("3.00");
  });
  it("keeps a typed total, and says by how much it is off", () => {
    const typed = { ...withFigure(book, opened, { quantity: "3" }), total: "4.00" };
    expect(draftMismatch(book, typed)).toBe(-50);
    expect(draftMismatch(book, opened)).toBeNull();
    expect(lineChanges(book, typed, opened)).toEqual({ quantity: 3, lineTotal: 400 });
  });
  it("saves only what was changed, and clears what was emptied", () => {
    const draft = { ...opened, code: " 42 ", price: "", budgetCategoryId: "food" };
    expect(lineChanges(book, draft, opened)).toEqual({
      code: "42",
      unitPrice: null,
      lineTotal: 300,
      budgetCategoryId: "food",
    });
  });
  it("refuses figures that do not read", () => {
    expect(lineProblem(book, opened)).toBeNull();
    expect(lineProblem(book, { ...opened, quantity: "two" })).toContain("quantity");
    expect(lineProblem(book, { ...opened, price: "cheap" })).toContain("price");
    expect(lineProblem(book, { ...opened, total: "" })).toContain("total");
  });
});
