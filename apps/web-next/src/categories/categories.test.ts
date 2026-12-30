import { describe, expect, it } from "@effect/vitest";
import { category, categoryGroup } from "#testing/fixtures";
import { choosesGroup, draftFor, planCategory, transferTargets, wordsFor } from "./dialog-plan.ts";
import { categoryChoices } from "./options.ts";
import { CategoryRequestSchema } from "./request.ts";
import { categoryRuleCount, groupRuleCount, rulesLine } from "./rule-counts.ts";
import { scrollStep } from "./autoscroll.ts";

const food = category("food", "usual");

const usual = categoryGroup("usual", [food, category("snacks", "usual", "food")]);

const savings = categoryGroup("savings", [category("rainy", "savings")]);

const income = categoryGroup("income", [category("salary", "income")]);

const groups = [usual, savings, income];

const valuesOf = (options: Parameters<typeof categoryChoices>[0]) =>
  categoryChoices(options).map(({ value }) => value);

describe("the categories to choose from", () => {
  it("leave out income unless asked, and one category when excluded", () => {
    expect(valuesOf({ groups })).toStrictEqual(["food", "snacks", "rainy"]);
    expect(valuesOf({ groups, income: true, exclude: "food" })).toStrictEqual([
      "snacks",
      "rainy",
      "salary",
    ]);
  });

  it("start with To Budget when money can go there, and indent under their group", () => {
    expect(categoryChoices({ groups: [usual], toBudget: true })).toStrictEqual([
      { value: "to-budget", label: "To Budget" },
      { value: "food", label: "food", depth: 0, group: "usual" },
      { value: "snacks", label: "snacks", depth: 1, group: "usual" },
    ]);
  });
});

describe("the category dialog", () => {
  const creating = CategoryRequestSchema.CreatingCategory({ group: null, parent: null });

  const typed = { name: " Bike ", description: "Repairs", groupId: "usual", transfer: null };

  it("names what it is about", () => {
    const under = CategoryRequestSchema.CreatingCategory({ group: usual, parent: food });

    expect(wordsFor(creating).title).toBe("New category");
    expect(wordsFor(under).title).toBe("New subcategory of food");
    expect(wordsFor(CategoryRequestSchema.EditingGroup({ group: usual })).title).toBe("Edit usual");
  });

  it("asks for a group only when the request has none, starting on the first expense group", () => {
    const inGroup = CategoryRequestSchema.CreatingCategory({ group: usual, parent: null });

    expect(choosesGroup(creating)).toBe(true);
    expect(choosesGroup(inGroup)).toBe(false);
    expect(draftFor(creating, [income, usual]).groupId).toBe("usual");
  });

  it("creates in the group chosen, or under the parent alone", () => {
    const under = CategoryRequestSchema.CreatingCategory({ group: usual, parent: food });

    expect(planCategory(creating, typed)).toStrictEqual({
      kind: "create-category",
      name: "Bike",
      description: "Repairs",
      place: { groupId: "usual" },
    });
    expect(planCategory(under, typed)).toMatchObject({ place: { parent: "food" } });
  });

  it("does nothing without a name or a group", () => {
    expect(planCategory(creating, { ...typed, name: " " }).kind).toBe("incomplete");
    expect(planCategory(creating, { ...typed, groupId: null }).kind).toBe("incomplete");
  });

  it("moves what a deleted category holds within its own section, never to itself", () => {
    const deleting = CategoryRequestSchema.DeletingCategory({ category: food, group: usual });

    const deletingIncome = CategoryRequestSchema.DeletingCategory({
      category: category("salary", "income"),
      group: income,
    });

    expect(valuesOf(transferTargets(deleting, groups))).toStrictEqual(["snacks", "rainy"]);
    expect(valuesOf(transferTargets(deletingIncome, groups))).toStrictEqual([]);
    expect(
      valuesOf(transferTargets(CategoryRequestSchema.DeletingGroup({ group: usual }), groups)),
    ).toStrictEqual(["rainy"]);
    expect(planCategory(deleting, { ...typed, transfer: "rainy" })).toStrictEqual({
      kind: "delete-category",
      id: "food",
      payload: { transferCategory: "rainy" },
    });
  });
});

const rule = (values: readonly string[], set: string) => ({
  conditions: [{ field: "category", op: "oneOf", value: values }] as const,
  actions: [{ op: "set", field: "category", value: set }] as const,
});

describe("the rules that name a category", () => {
  it("count once each, in a condition or an action", () => {
    const rules = [rule(["food", "fun"], "food"), rule([], "fun")];

    expect(categoryRuleCount(rules, "food")).toBe(1);
    expect(categoryRuleCount(rules, "fun")).toBe(2);
    expect(categoryRuleCount(rules, "rent")).toBe(0);
  });

  it("count for a group when they name it or any of its categories", () => {
    const rules = [
      rule(["food", "snacks"], "food"),
      { conditions: [{ field: "category_group", op: "is", value: "usual" }], actions: [] } as const,
      rule([], "rainy"),
    ];

    expect(groupRuleCount(rules, usual)).toBe(2);
    expect([0, 1, 2].map(rulesLine)).toStrictEqual(["No rules", "1 rule", "2 rules"]);
  });
});

describe("scrolling while a row is dragged", () => {
  it("starts in the outer fifths, faster nearer the edge, and rests in the middle", () => {
    const edges = { top: 0, bottom: 500 };

    expect(scrollStep(edges, 250)).toBe(0);
    expect(scrollStep(edges, 50)).toBe(-12);
    expect(scrollStep(edges, 490)).toBeGreaterThan(scrollStep(edges, 410));
    expect(scrollStep(edges, 900)).toBe(24);
    expect(scrollStep({ top: 0, bottom: 0 }, 10)).toBe(0);
  });
});
