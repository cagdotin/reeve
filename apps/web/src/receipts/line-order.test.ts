import { describe, expect, it } from "@effect/vitest";
import * as fc from "fast-check";
import { beforeWhenMoved } from "./line-order.ts";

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
