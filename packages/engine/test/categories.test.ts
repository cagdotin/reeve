import { Effect } from "effect";
import { currentMonth, firstDay } from "@reeve/contract/rules";
import { beforeEach, describe, expect, it } from "@effect/vitest";
import { scratch, present } from "./helpers.ts";
import type { BookInput, OperationFailure, Scratch } from "./helpers.ts";

let s: Scratch;

beforeEach(() =>
  Effect.gen(function* setUp() {
    s = yield* scratch;
  }),
);

const month = currentMonth();

const day = firstDay(month);

const setup = Effect.fnUntraced(function* setup(budgetType: "envelope" | "tracking" = "envelope") {
  const { id: book } = yield* s.call("create_book", { name: "Test" });
  if (budgetType === "tracking") {
    yield* s.call("update_book", { book, budgetType });
  }
  const groups = yield* s.call("list_categories", { book });
  const income = groups.find((g) => g.isIncome);
  const [usual] = groups;
  const health = yield* s.call("create_category_group", { book, name: "Health" });
  const create = (name: string, more: Partial<BookInput<"create_category">>) =>
    s.call("create_category", { book, name, ...more });
  const medical = yield* create("Medical", { groupId: health.id });
  const fitness = yield* create("Fitness", { groupId: health.id });
  const psychiatrist = yield* create("Psychiatrist", { parent: medical.id });
  const dentist = yield* create("Dentist", { parent: medical.id });
  const ortho = yield* create("Orthodontics", { parent: dentist.id });
  const checking = yield* s.call("create_account", {
    book,
    name: "Checking",
    balance: 100_000,
    date: day,
  });
  const list = Effect.fnUntraced(function* list() {
    return (yield* s.call("list_categories", { book })).find((g) => g.id === health.id);
  });
  const names = Effect.fnUntraced(function* names() {
    return present(yield* list()).categories.map((c) => c.name);
  });
  return {
    book,
    income,
    usual,
    health,
    medical,
    fitness,
    psychiatrist,
    dentist,
    ortho,
    checking,
    list,
    names,
  };
});

const message = (error: OperationFailure) => error.message;

describe("nested categories", () => {
  it.effect("creates subcategories in tree order, taking the parent's group", () =>
    Effect.gen(function* createsSubcategoriesInTreeOrderTaking() {
      const { health, ortho, dentist, names } = yield* setup();
      expect(ortho.groupId).toBe(health.id);
      expect(ortho.parentId).toBe(dentist.id);
      expect(yield* names()).toEqual([
        "Medical",
        "Psychiatrist",
        "Dentist",
        "Orthodontics",
        "Fitness",
      ]);
    }),
  );

  it.effect("keeps a subcategory in its parent's group", () =>
    Effect.gen(function* keepsASubcategoryInItsParent() {
      const { book, usual, medical } = yield* setup();
      const error = yield* s.fails("create_category", {
        book,
        name: "X",
        parent: medical.id,
        groupId: present(usual).id,
      });
      expect(message(error)).toContain("parent's group");
    }),
  );

  it.effect("limits nesting to categoryDepth", () =>
    Effect.gen(function* limitsNestingToCategorydepth() {
      const { book, medical, ortho, fitness } = yield* setup();
      const error = yield* s.fails("create_category", { book, name: "Braces", parent: ortho.id });
      expect(message(error)).toContain("at most 3 levels");
      yield* s.call("update_book", { book, categoryDepth: 4 });
      yield* s.call("create_category", { book, name: "Braces", parent: ortho.id });
      const move = yield* s.fails("move_category", {
        book,
        id: medical.id,
        parent: fitness.id,
      });

      expect(
        message(move),
        "Moving the Medical subtree (4 levels) under Fitness would make 5.",
      ).toContain("at most 4 levels");
    }),
  );

  it.effect("refuses to lower categoryDepth below the deepest nesting", () =>
    Effect.gen(function* refusesToLowerCategorydepthBelowThe() {
      const { book, ortho, dentist } = yield* setup();
      expect(message(yield* s.fails("update_book", { book, categoryDepth: 2 }))).toContain(
        "nest 3 levels deep",
      );
      expect(message(yield* s.fails("update_book", { book, categoryDepth: 0 }))).toContain(
        "at least 1",
      );
      yield* s.call("move_category", { book, id: ortho.id, parent: null });
      expect((yield* s.call("update_book", { book, categoryDepth: 2 })).categoryDepth).toBe(2);
      yield* s.call("move_category", { book, id: dentist.id, parent: null });
      yield* s.call("move_category", {
        book,
        id: present(
          (yield* s.call("list_categories", { book }))
            .flatMap((g) => g.categories)
            .find((c) => c.name === "Psychiatrist"),
        ).id,
        parent: null,
      });
      expect((yield* s.call("update_book", { book, categoryDepth: 1 })).categoryDepth).toBe(1);
      const flat = yield* s.fails("create_category", { book, name: "X", parent: dentist.id });
      expect(message(flat)).toContain("at most 1 level deep");
    }),
  );

  it.effect("rejects cycles", () =>
    Effect.gen(function* rejectsCycles() {
      const { book, medical, ortho } = yield* setup();
      expect(
        message(yield* s.fails("move_category", { book, id: medical.id, parent: ortho.id })),
      ).toContain("under itself");
      expect(
        message(yield* s.fails("move_category", { book, id: medical.id, parent: medical.id })),
      ).toContain("under itself");
    }),
  );

  it.effect("rejects a parent of the other kind or a system account", () =>
    Effect.gen(function* rejectsAParentOfTheOther() {
      const { book, income, medical } = yield* setup();
      const [salary] = present(income).categories;
      expect(
        message(
          yield* s.fails("move_category", { book, id: present(salary).id, parent: medical.id }),
        ),
      ).toContain("parent's kind");
      const transfer = { book, id: medical.id, transferCategory: present(salary).id };
      expect(message(yield* s.fails("delete_category", transfer))).toContain("same kind");
      const opening = (yield* s.call("list_ledger_accounts", { book })).find(
        (a) => a.system === "uncategorized" || a.system === "opening",
      );
      expect(
        message(
          yield* s.fails("create_category", { book, name: "X", parent: present(opening).id }),
        ),
      ).toContain("system account");
    }),
  );

  it.effect("moves a subtree into another group, with every descendant", () =>
    Effect.gen(function* movesASubtreeIntoAnotherGroup() {
      const { book, usual, dentist, names } = yield* setup();
      yield* s.call("move_category", { book, id: dentist.id, groupId: present(usual).id });
      expect(yield* names()).toEqual(["Medical", "Psychiatrist", "Fitness"]);
      const usualNow = (yield* s.call("list_categories", { book })).find(
        (g) => g.id === present(usual).id,
      );
      const moved = present(usualNow).categories.filter((c) =>
        ["Dentist", "Orthodontics"].includes(c.name),
      );
      expect(moved.map((c) => [c.name, c.groupId])).toEqual([
        ["Dentist", present(usual).id],
        ["Orthodontics", present(usual).id],
      ]);
      expect(present(moved[0]).parentId).toBeNull();
      expect(present(moved[1]).parentId).toBe(dentist.id);
    }),
  );

  it.effect("moves before a sibling, taking that sibling's parent", () =>
    Effect.gen(function* movesBeforeASiblingTakingThat() {
      const { book, fitness, psychiatrist, names } = yield* setup();
      yield* s.call("move_category", { book, id: fitness.id, before: psychiatrist.id });
      expect(yield* names()).toEqual([
        "Medical",
        "Fitness",
        "Psychiatrist",
        "Dentist",
        "Orthodontics",
      ]);
    }),
  );

  it.effect("undoes a move", () =>
    Effect.gen(function* undoesAMove() {
      const { book, usual, dentist, names } = yield* setup();
      const before = yield* names();
      yield* s.call("move_category", { book, id: dentist.id, groupId: present(usual).id });
      expect(yield* names()).not.toEqual(before);
      expect((yield* s.call("undo", { book })).done).toBe(true);
      expect(yield* names()).toEqual(before);
      expect(
        present(
          (yield* s.call("list_categories", { book })).find((g) => g.id === present(usual).id),
        ).categories.some((c) => c.name === "Orthodontics"),
      ).toBe(false);
    }),
  );

  it.effect("moves children up to the deleted category's parent, in its place", () =>
    Effect.gen(function* movesChildrenUpToTheDeleted() {
      const { book, medical, dentist, ortho, list, names } = yield* setup();
      yield* s.call("create_category", { book, name: "Braces", parent: dentist.id });
      yield* s.call("delete_category", { book, id: dentist.id });
      expect(yield* names()).toEqual([
        "Medical",
        "Psychiatrist",
        "Orthodontics",
        "Braces",
        "Fitness",
      ]);
      const { categories } = present(yield* list());
      expect(present(categories.find((c) => c.id === ortho.id)).parentId).toBe(medical.id);
      yield* s.call("delete_category", { book, id: medical.id });
      expect(present(yield* list()).categories.every((c) => c.parentId === null)).toBe(true);
    }),
  );

  it.effect("deletes a group with nested categories", () =>
    Effect.gen(function* deletesAGroupWithNestedCategories() {
      const { book, usual, health } = yield* setup();
      const [parent] = present(usual).categories;
      yield* s.call("create_category", { book, name: "Snacks", parent: present(parent).id });
      const others = (yield* s.call("list_categories", { book })).filter((g) => g.id !== health.id);
      yield* s.call("delete_category_group", { book, id: health.id });
      expect(yield* s.call("list_categories", { book })).toEqual(others);
    }),
  );

  it.effect.each(["envelope", "tracking"] as const)(
    "rolls up totals in get_budget (%s)",
    (budgetType) =>
      Effect.gen(function* rollsUpTotalsInGetBudget() {
        const { book, health, medical, dentist, ortho, fitness, checking } =
          yield* setup(budgetType);
        const budget = (category: string, amount: number) =>
          s.call("set_budget", { book, month, category, amount });
        yield* budget(medical.id, 1000);
        yield* budget(dentist.id, 2000);
        yield* budget(ortho.id, 4000);
        yield* budget(fitness.id, 8000);
        yield* s.call("create_transaction", {
          book,
          date: day,
          account: checking.id,
          amount: -300,
          category: ortho.id,
        });
        const view = yield* s.call("get_budget", { book, month });
        const row = (id: string) => present(view.months[0]).categories.find((c) => c.id === id);
        expect(present(row(ortho.id)).total).toEqual({
          budgeted: 4000,
          spent: -300,
          balance: 3700,
        });
        expect(present(row(dentist.id)).budgeted).toBe(2000);
        expect(present(row(dentist.id)).total).toEqual({
          budgeted: 6000,
          spent: -300,
          balance: 5700,
        });
        expect(present(row(medical.id)).total).toEqual({
          budgeted: 7000,
          spent: -300,
          balance: 6700,
        });
        const group = present(view.months[0]).groups.find((g) => g.id === health.id);
        expect(group).toMatchObject({ budgeted: 15_000, spent: -300, balance: 14_700 });
        const { summary } = present(view.months[0]);
        expect(summary.type === "envelope" ? summary.toBudget : summary.budgetedExpenses).toBe(
          budgetType === "envelope" ? 100_000 - 15_000 : 15_000,
        );
      }),
  );
});

describe("move_category_group", () => {
  it.effect("moves a group up and down among the groups of its kind", () =>
    Effect.gen(function* movesAGroupUpAndDown() {
      const { id: book } = yield* s.call("create_book", { name: "Test" });
      const [usual, savings] = yield* s.call("list_categories", { book });
      const names = Effect.fnUntraced(function* names(before: string | null) {
        return (yield* s.call("move_category_group", { book, id: present(usual).id, before })).map(
          (g) => g.name,
        );
      });
      expect(yield* names(null)).toEqual(["Investments and Savings", "Usual Expenses", "Income"]);
      expect(yield* names(present(savings).id)).toEqual([
        "Usual Expenses",
        "Investments and Savings",
        "Income",
      ]);
    }),
  );
});

describe("a category's description", () => {
  it.effect("starts empty, is set on create or update, clears when blank, and undoes", () =>
    Effect.gen(function* startsEmptyIsSetOnCreate() {
      const { id: book } = yield* s.call("create_book", { name: "Descriptions" });
      const groups = yield* s.call("list_categories", { book });
      const [group] = groups;
      expect(present(present(group).categories[0]).description).toBeNull();
      const bike = yield* s.call("create_category", {
        book,
        name: "Bike",
        groupId: present(group).id,
        description: "  Repairs and parts  ",
      });
      expect(bike.description).toBe("Repairs and parts");
      const changed = yield* s.call("update_category", {
        book,
        id: bike.id,
        description: "Only repairs",
      });
      expect(changed.description).toBe("Only repairs");
      yield* s.call("undo", { book });
      const restored = (yield* s.call("list_categories", { book }))
        .flatMap((each) => each.categories)
        .find((each) => each.id === bike.id);
      expect(present(restored).description).toBe("Repairs and parts");
      const cleared = yield* s.call("update_category", { book, id: bike.id, description: "   " });
      expect(cleared.description).toBeNull();
    }),
  );
});

describe("a group's description", () => {
  it.effect("starts empty, is set on create or update, and clears when blank", () =>
    Effect.gen(function* startsEmptyIsSetOnCreate() {
      const { id: book } = yield* s.call("create_book", { name: "Group descriptions" });
      expect(present((yield* s.call("list_categories", { book }))[0]).description).toBeNull();
      const group = yield* s.call("create_category_group", {
        book,
        name: "Home",
        description: " Keeping the house running ",
      });
      expect(group.description).toBe("Keeping the house running");
      const changed = yield* s.call("update_category_group", {
        book,
        id: group.id,
        description: "The house",
      });
      expect(changed.description).toBe("The house");
      const cleared = yield* s.call("update_category_group", {
        book,
        id: group.id,
        description: "",
      });
      expect(cleared.description).toBeNull();
    }),
  );
});
