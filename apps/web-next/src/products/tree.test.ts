import { describe, expect, it } from "vitest";
import { mergeClash, parentsOf, withKinds } from "./tree.ts";

describe("withKinds", () => {
  it("takes in every level under a product, and survives a loop", () => {
    const list = [
      { id: "a", parentId: null },
      { id: "b", parentId: "a" },
      { id: "c", parentId: "b" },
      { id: "d", parentId: null },
    ];

    expect([...withKinds(list, "a")]).toEqual(["a", "b", "c"]);
    expect([...withKinds(list, "d")]).toEqual(["d"]);
  });
});

describe("mergeClash", () => {
  it("is about the kind of unit, not the unit", () => {
    expect(mergeClash(["ml"], "l")).toBe(false);
    expect(mergeClash(["kg", "ml"], "l")).toBe(true);
    expect(mergeClash(["piece"], "pack")).toBe(false);
  });
});

describe("parentsOf", () => {
  it("takes in every product above one, and survives a loop", () => {
    const list = [
      { id: "a", parentId: "c" },
      { id: "b", parentId: "a" },
      { id: "c", parentId: "b" },
    ];

    expect([...parentsOf(list, "b")]).toEqual(["a", "c", "b"]);
    expect([...parentsOf(list, "x")]).toEqual([]);
  });
});
