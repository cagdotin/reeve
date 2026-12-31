import { describe, expect, it } from "@effect/vitest";
import { book } from "#testing/fixtures";
import { EMPTY_LINE, readLine } from "./new-line.ts";

const read = (typed: Partial<typeof EMPTY_LINE>) => readLine(book, { ...EMPTY_LINE, ...typed });

describe("readLine", () => {
  it("needs a text, and a price or a total", () => {
    expect(read({}).line).toBeNull();
    expect(read({ text: "Milk" }).line).toBeNull();
    expect(read({ total: "1.00" }).line).toBeNull();
    expect(read({ text: "  ", total: "1.00" }).line).toBeNull();
  });
  it("computes what it comes to from the price, and leaves the total to the server", () => {
    expect(read({ text: " Milk ", quantity: "2", price: "1.65" })).toEqual({
      computed: 330,
      line: { text: "Milk", quantity: 2, unitPrice: 165 },
    });
  });
  it("sends a typed total, a refund included", () => {
    expect(read({ text: "Deposit", total: "-0.25" }).line).toEqual({
      text: "Deposit",
      quantity: 1,
      lineTotal: -25,
    });
  });
});
