import { describe, expect, it } from "@effect/vitest";
import * as fc from "fast-check";
import { beforeWhenMoved, mismatchOf, typedLine } from "./live-line.ts";

const line = { quantity: 2, unitPrice: 150, lineTotal: 300 };

describe("typedLine", () => {
  it("computes the total as the quantity or the price is typed", () => {
    expect(typedLine(line, { quantity: 3 }).lineTotal).toBe(450);
    expect(typedLine(line, { unitPrice: 99 }).lineTotal).toBe(198);
  });
  it("keeps a typed total over the computed one, and says by how much it is off", () => {
    expect(typedLine(line, { quantity: 3, lineTotal: 400 }).lineTotal).toBe(400);
    expect(mismatchOf(line, { quantity: 3, lineTotal: 400 })).not.toBeNull();
    expect(mismatchOf(line, {})).toBeNull();
  });
  it("keeps the total when the price is cleared", () => {
    expect(typedLine(line, { unitPrice: null })).toEqual({ ...line, unitPrice: null });
  });
});

const ids = fc.uniqueArray(fc.string({ minLength: 1 }), { minLength: 1, maxLength: 8 });

describe("beforeWhenMoved", () => {
  it("names the line that follows once one has moved a place", () => {
    fc.assert(
      fc.property(ids, fc.nat(), fc.constantFrom(-1 as const, 1 as const), (all, seed, by) => {
        const index = seed % all.length;
        fc.pre(index + by >= 0 && index + by < all.length);
        const id = all[index] ?? "";
        const others = all.filter((each) => each !== id);
        const before = beforeWhenMoved(all, id, by);
        expect(before === null ? others.length : others.indexOf(before ?? "")).toBe(index + by);
      }),
    );
  });
  it("says nothing for a line that is gone or already first", () => {
    expect(beforeWhenMoved(["a", "b"], "c", 1)).toBeUndefined();
    expect(beforeWhenMoved(["a", "b"], "a", -1)).toBeUndefined();
  });
});
