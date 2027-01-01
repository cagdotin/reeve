import { formatAmount } from "@reeve/contract/rules";
import type { MoneyFormat } from "@reeve/contract/rules";
import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import {
  displayUnit,
  formatPrice,
  isShownImage,
  parsePrice,
  parseQuantity,
  photoUrl,
} from "./measures.ts";

const formats = fc.constantFrom<MoneyFormat["numberFormat"]>(
  "comma-dot",
  "dot-comma",
  "space-comma",
);

describe("a unit price", () => {
  it("is read back as it was shown, fractions of a cent included", () => {
    fc.assert(
      fc.property(formats, fc.integer({ min: 1, max: 5_000_000 }), (numberFormat, hundredths) => {
        const money = { numberFormat, hideFraction: false };
        const price = hundredths / 100;
        const shown = formatPrice(price, (amount) => formatAmount(amount, money));
        expect(parsePrice(shown, money)).toBeCloseTo(price, 6);
      }),
    );
  });
  it("is nothing when nothing or no number is typed", () => {
    const money: MoneyFormat = { numberFormat: "comma-dot", hideFraction: false };
    expect(parsePrice("  ", money)).toBeNull();
    expect(parsePrice("abc", money)).toBeNull();
  });
});

describe("a quantity", () => {
  it("takes a comma or a point, and nothing else", () => {
    expect(parseQuantity(" 1,5 ")).toBe(1.5);
    expect(parseQuantity("0.25")).toBe(0.25);
    expect(parseQuantity("")).toBeNull();
    expect(parseQuantity("two")).toBeNull();
  });
});

describe("the unit a price is shown per", () => {
  it("is the larger one for grams and millilitres", () => {
    expect(displayUnit("g")).toEqual({ label: "kg", factor: 1000 });
    expect(displayUnit("ml")).toEqual({ label: "L", factor: 1000 });
    expect(displayUnit("piece")).toEqual({ label: "pc", factor: 1 });
  });
});

describe("a photo's address", () => {
  it("escapes what the ids hold", () => {
    expect(photoUrl("a/b", "c d")).toBe("/api/books/a%2Fb/receipt-photos/c%20d/file");
  });
});

describe("a photo the page shows", () => {
  it("is a picture a browser can draw, so not a PDF or an old HEIC or TIFF", () => {
    expect(isShownImage("image/jpeg")).toBe(true);
    for (const other of ["image/heic", "image/heif", "image/tiff", "application/pdf"]) {
      expect(isShownImage(other)).toBe(false);
    }
  });
});
