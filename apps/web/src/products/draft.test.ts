import type { Product } from "@reeve/contract/catalog";
import { describe, expect, it } from "vitest";
import { changesOf, draftOf, isEdited, isSaveable, misreadsSize } from "./draft.ts";

const milk: Product = {
  id: "p1",
  name: "Milk",
  parentId: null,
  itemCategoryId: "dairy",
  effectiveItemCategoryId: "dairy",
  unit: "l",
  size: 1.5,
  sizeUnit: "l",
  notes: null,
  archived: false,
  purchaseCount: 0,
  lastPrice: null,
};

describe("a product's draft", () => {
  it("starts with nothing to save", () => {
    expect(isEdited(draftOf(milk), milk)).toBe(false);
    expect(isEdited(draftOf(null), null)).toBe(false);
  });
  it("sends only what changed", () => {
    const draft = { ...draftOf(milk), name: " Oat milk ", notes: "the blue one", size: "1.5" };
    expect(changesOf(draft, milk)).toEqual({ name: "Oat milk", notes: "the blue one" });
  });
  it("clears what is emptied", () => {
    const draft = { ...draftOf(milk), itemCategoryId: null, size: " " };
    expect(changesOf(draft, milk)).toEqual({ itemCategoryId: null, size: null });
  });
  it("refuses a size that is not a number, and a product with no name", () => {
    const misread = { ...draftOf(milk), size: "a lot" };
    expect(misreadsSize(misread)).toBe(true);
    expect(isSaveable(misread)).toBe(false);
    expect(isEdited(misread, milk)).toBe(true);
    expect(isSaveable({ ...draftOf(milk), name: " " })).toBe(false);
    expect(isSaveable(draftOf(milk))).toBe(true);
  });
});
