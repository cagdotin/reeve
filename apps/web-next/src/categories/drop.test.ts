import type { CategoryGroup } from "@reeve/contract";
import { categoryLevels, categorySubtree } from "@reeve/contract/rules";
import { describe, expect, it } from "@effect/vitest";
import * as fc from "fast-check";
import { category, categoryGroup as group } from "#testing/fixtures";
import { draggedRows, nameOf, resolveDrop, rowNamed } from "./drop.ts";
import type { Drop, Target } from "./drop.ts";

const groups = [
  group("usual", [
    category("food", "usual"),
    category("health", "usual"),
    category("medical", "usual", "health"),
    category("dentist", "usual", "medical"),
    category("bills", "usual"),
  ]),
  group("savings", [category("rainy", "savings")]),
  group("income", [category("salary", "income")]),
];

const row = (id: string, groupId: string, expanded = false): Target => ({
  kind: "category",
  id,
  groupId,
  expanded,
});

const header = (id: string): Target => ({ kind: "group", id });

const drag = (id: string, target: Target, fraction: number, maxDepth = 3) =>
  resolveDrop(groups, { kind: "category", id }, target, fraction, maxDepth);

const dragGroup = (id: string, target: Target, fraction: number) =>
  resolveDrop(groups, { kind: "group", id }, target, fraction, 3);

describe("resolveDrop for groups", () => {
  it("places a group before or after another of its kind", () => {
    expect(dragGroup("savings", header("usual"), 0.2)).toMatchObject({
      before: "usual",
      mark: { row: "section:usual", edge: "before" },
    });
    expect(dragGroup("usual", row("rainy", "savings"), 0.5)).toMatchObject({
      before: null,
      mark: { row: "section:savings", edge: "after" },
    });
  });

  it("ignores drops that move nothing or cross into income", () => {
    expect(dragGroup("usual", header("savings"), 0.2)).toBeNull();
    expect(dragGroup("usual", row("food", "usual"), 0.5)).toBeNull();
    expect(dragGroup("usual", header("income"), 0.8)).toBeNull();
  });
});

describe("resolveDrop for categories", () => {
  it("reorders among siblings by the top and bottom thirds", () => {
    expect(drag("bills", row("food", "usual"), 0.1)).toMatchObject({
      parent: null,
      before: "food",
      mark: { row: "category:food", edge: "before", level: 0 },
    });
    expect(drag("food", row("bills", "usual"), 0.9)).toMatchObject({ parent: null, before: null });
    expect(drag("food", row("health", "usual"), 0.9)).toMatchObject({
      parent: null,
      before: "bills",
    });
  });

  it("nests under the row dropped on in the middle, last", () => {
    expect(drag("food", row("medical", "usual"), 0.5)).toMatchObject({
      groupId: "usual",
      parent: "medical",
      before: null,
      mark: { edge: "inside", level: 2 },
    });
  });

  it("puts a drop below an expanded parent first among its subcategories", () => {
    expect(drag("food", row("health", "usual", true), 0.9)).toMatchObject({
      parent: "health",
      before: "medical",
      mark: { row: "category:health", edge: "after", level: 1 },
    });
  });

  it("moves a category out of its parent and into another group", () => {
    expect(drag("dentist", row("food", "usual"), 0.1)).toMatchObject({
      parent: null,
      before: "food",
    });
    expect(drag("medical", header("savings"), 0.5)).toMatchObject({
      groupId: "savings",
      parent: null,
      before: "rainy",
      mark: { row: "group:savings", edge: "inside" },
    });
    expect(drag("medical", row("rainy", "savings"), 0.5)).toMatchObject({
      groupId: "savings",
      parent: "rainy",
    });
  });

  it("refuses drops into its own subtree, past the depth, across kinds or in place", () => {
    expect(drag("health", row("dentist", "usual"), 0.5)).toBeNull();
    expect(drag("medical", row("food", "usual"), 0.5, 2)).toBeNull();
    expect(drag("health", row("bills", "usual"), 0.5)).toBeNull();
    expect(drag("food", row("salary", "income"), 0.5)).toBeNull();
    expect(drag("food", row("health", "usual"), 0.1)).toBeNull();
    expect(drag("health", row("food", "usual"), 0.9)).toBeNull();
    expect(drag("food", header("usual"), 0.5)).toBeNull();
  });
});

const moved = (drop: Extract<Drop, { kind: "category" }>): readonly CategoryGroup[] => {
  const home = groups.find(({ categories }) => categories.some(({ id }) => id === drop.id));
  const family = categorySubtree(home?.categories ?? [], drop.id);

  const moving = (home?.categories ?? []).flatMap((each) => {
    if (!family.has(each.id)) {
      return [];
    }

    return [
      {
        ...each,
        groupId: drop.groupId,
        parentId: each.id === drop.id ? drop.parent : each.parentId,
      },
    ];
  });

  return groups.map((each) => {
    const staying = each.categories.filter(({ id }) => !family.has(id));

    return {
      ...each,
      categories: each.id === drop.groupId ? [...staying, ...moving] : staying,
    };
  });
};

const rows = groups.flatMap((each) => [
  header(each.id),
  ...each.categories.flatMap(({ id }) => [row(id, each.id), row(id, each.id, true)]),
]);

const ids = groups.flatMap(({ categories }) => categories.map(({ id }) => id));

const isIncome = (id: string) => id === "salary";

describe("every category drop", () => {
  it("keeps the tree whole: no loops, no level too deep, the same section, an existing sibling", () => {
    fc.assert(
      fc.property(
        fc.constantFrom(...ids),
        fc.constantFrom(...rows),
        fc.double({ min: 0, max: 0.999, noNaN: true }),
        fc.integer({ min: 1, max: 4 }),
        (id, target, fraction, maxDepth) => {
          const drop = drag(id, target, fraction, maxDepth);

          if (drop?.kind !== "category") {
            return;
          }

          const after = moved(drop);
          const landed = after.find((each) => each.id === drop.groupId)?.categories ?? [];
          const family = categorySubtree(landed, id);
          const levels = categoryLevels(landed);

          const siblings = landed.flatMap((each) =>
            each.parentId === drop.parent && each.id !== id ? [each.id] : [],
          );

          expect(after.flatMap(({ categories }) => categories)).toHaveLength(ids.length);
          expect(drop.parent === null || !family.has(drop.parent)).toBe(true);
          expect(Math.max(...[...family].map((each) => levels.get(each) ?? 0))).toBeLessThan(
            maxDepth,
          );
          expect(isIncome(id)).toBe(drop.groupId === "income");
          expect(drop.before === null || siblings.includes(drop.before)).toBe(true);
        },
      ),
    );
  });
});

describe("the dragged row", () => {
  it("takes its subcategories with it, and a group stands alone", () => {
    expect([...draggedRows(groups, { kind: "category", id: "health" })]).toStrictEqual([
      "health",
      "medical",
      "dentist",
    ]);
    expect([...draggedRows(groups, { kind: "group", id: "usual" })]).toStrictEqual(["usual"]);
    expect(draggedRows(groups, null).size).toBe(0);
  });

  it("is read from the row's own name, whatever the id holds", () => {
    expect(rowNamed("category:a:b")).toStrictEqual({ kind: "category", id: "a:b" });
    expect(rowNamed("section:a")).toBeNull();
    expect(nameOf(groups, { kind: "category", id: "medical" })).toBe("medical");
  });
});
