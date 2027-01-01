import { describe, expect, it } from "@effect/vitest";
import { renderSuccess } from "../src/render.ts";

const line = {
  position: 1,
  text: "MILK 1L",
  quantity: 1,
  unit: null,
  lineTotal: 129,
  product: null,
  effectiveBudgetCategory: null,
};

const RECEIPT = {
  id: "receipt-1",
  date: "2026-10-10",
  time: null,
  payee: "Hofer",
  total: 89,
  lines: [{ ...line, id: "line-1" }],
  adjustments: [{ id: "adjustment-1", kind: "coupon", description: null, amount: -40 }],
  payments: [],
  photos: [{ id: "photo-1", path: "/receipts/a.jpg" }],
  status: { balanced: true, matched: false, categorized: false, applied: false, expectedTotal: 89 },
  warnings: [],
};

describe("a receipt on the command line", () => {
  it("shows the id of every part that another command takes", () => {
    const shown = renderSuccess("get_receipt", RECEIPT) ?? [];
    const rowOf = (text: string) => shown.find((each) => each.includes(text));
    expect(rowOf("MILK 1L")).toMatch(/ {2}line-1$/u);
    expect(rowOf("coupon")).toMatch(/ {2}adjustment-1$/u);
    expect(rowOf("a.jpg")).toMatch(/ {2}photo-1$/u);
  });
});
