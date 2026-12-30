import { describe, expect, it } from "@effect/vitest";
import type { ItemCategory } from "@reeve/contract/catalog";
import { categoryMoves } from "./category-moves.ts";
import type { CategoryMove } from "./category-moves.ts";

const category = (id: string, parentId: string | null = null): ItemCategory => ({
  id,
  name: id,
  parentId,
  hidden: false,
  sortOrder: 0,
  depth: parentId === null ? 0 : 1,
  budgetCategoryId: null,
  effectiveBudgetCategoryId: null,
});

const tree = [
  category("a"),
  category("a1", "a"),
  category("a2", "a"),
  category("b"),
  category("c"),
];

const movesOf = (id: string) => categoryMoves(tree, category(id, id.length > 1 ? "a" : null));

const siblingsAfter = (id: string, { before, parentId }: CategoryMove) => {
  const others = tree.filter((each) => each.parentId === parentId && each.id !== id);
  const ids = others.map((each) => each.id);

  return ids.toSpliced(before === null ? ids.length : ids.indexOf(before), 0, id);
};

const after = (id: string, move: CategoryMove | null) =>
  move === null ? null : siblingsAfter(id, move);

describe("categoryMoves", () => {
  it("moves up and down among its siblings", () => {
    expect(after("b", movesOf("b").up)).toEqual(["b", "a", "c"]);
    expect(after("b", movesOf("b").down)).toEqual(["a", "c", "b"]);
    expect(after("a", movesOf("a").down)).toEqual(["b", "a", "c"]);
  });
  it("offers no way past the ends", () => {
    expect(movesOf("a").up).toBeNull();
    expect(movesOf("a").into).toBeNull();
    expect(movesOf("c").down).toBeNull();
    expect(movesOf("a").out).toBeNull();
  });
  it("moves into the one above, and out to just after its parent", () => {
    expect(movesOf("b").into).toEqual({ parentId: "a", before: null });
    expect(after("a1", movesOf("a1").out)).toEqual(["a", "a1", "b", "c"]);
  });
});
