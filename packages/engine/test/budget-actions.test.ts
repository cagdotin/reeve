import { Effect } from "effect";
import { addMonths, currentMonth, firstDay } from "@reeve/contract/rules";
import { beforeEach, describe, expect, it } from "@effect/vitest";
import { scratch, present, trackingOf } from "./helpers.ts";
import type { Scratch } from "./helpers.ts";

let s: Scratch;

beforeEach(() =>
  Effect.gen(function* setUp() {
    s = yield* scratch;
  }),
);

const month = currentMonth();

const setup = Effect.fnUntraced(function* setup() {
  const { id: book } = yield* s.call("create_book", { name: "Test" });
  const expenses = (yield* s.call("list_categories", { book })).find((g) => !g.isIncome);
  const [food, other] = present(expenses).categories;

  const checking = yield* s.call("create_account", {
    book,
    name: "Checking",
    balance: 1_000_000,
    date: firstDay(addMonths(month, -6)),
  });

  for (let i = -4; i <= 2; i += 1) {
    const at = addMonths(month, i);

    for (const category of [food, other]) {
      yield* s.call("set_budget", {
        book,
        month: at,
        category: present(category).id,
        amount: 10_000,
      });
    }

    if (i < 0) {
      yield* s.call("create_transaction", {
        book,
        account: checking.id,
        date: firstDay(at),
        amount: -3000,
        category: present(food).id,
      });
    }
  }

  const budgeted = Effect.fnUntraced(function* budgeted(category: string) {
    const view = yield* s.call("get_budget", { book, month: addMonths(month, -4), count: 7 });

    return view.months.map(
      (each) => present(each.categories.find((row) => row.id === category)).budgeted,
    );
  });

  return { book, food, other, budgeted };
});

describe("an income category in an envelope budget", () => {
  const income = Effect.fnUntraced(function* income(book: string) {
    return present(
      present((yield* s.call("list_categories", { book })).find((g) => g.isIncome)).categories[0],
    ).id;
  });

  const REFUSED = /envelope budget/u;

  it.effect("refuses an amount, on every operation that assigns one", () =>
    Effect.gen(function* refusesAnAmountOnEveryOperation() {
      const { book, food } = yield* setup();
      const salary = yield* income(book);
      const budgetBefore = yield* s.call("get_budget", { book, month, count: 1 });

      const writes = [
        () => s.call("set_budget", { book, month, category: salary, amount: 300_000 }),
        () => s.call("move_budget", { book, month, from: "to-budget", to: salary, amount: 100 }),
        () =>
          s.call("move_budget", { book, month, from: salary, to: present(food).id, amount: 100 }),
        () => s.call("apply_budget_action", { book, month, action: "set-zero", category: salary }),
        () =>
          s.call("cover_overspending", { book, month, category: present(food).id, from: salary }),
        () => s.call("cover_overbudgeted", { book, month, category: salary }),
      ];

      for (const write of writes) {
        expect((yield* Effect.flip(write())).message).toMatch(REFUSED);
      }

      expect(yield* s.call("get_budget", { book, month, count: 1 })).toEqual(budgetBefore);
    }),
  );

  it.effect("skips its month-end rules and says so, leaving the rest of the cleanup to run", () =>
    Effect.gen(function* skipsItsMonthEndRulesAnd() {
      const { book, food, other } = yield* setup();
      const salary = yield* income(book);
      yield* s.call("set_category_targets", {
        book,
        category: salary,
        leftovers: [{ kind: "give-back" }],
      });
      yield* s.call("set_category_targets", {
        book,
        category: present(food).id,
        leftovers: [{ kind: "send", to: present(other).id }],
      });

      const result = yield* s.call("cleanup_templates", { book, month });

      expect(result.warnings.join(",")).toMatch(/income category/u);
      const budget = yield* s.call("get_budget", { book, month, count: 1 });

      const budgeted = (id: string) =>
        present(present(budget.months[0]).categories.find((row) => row.id === id)).budgeted;

      expect(budgeted(present(food).id), "Food's leftovers leave it").toBeLessThan(10_000);
      expect(budgeted(present(other).id), "the receiving category gets them").toBeGreaterThan(
        10_000,
      );
    }),
  );

  it.effect("still takes a hold-for-next-month mark", () =>
    Effect.gen(function* stillTakesAHoldForNext() {
      const { book } = yield* setup();
      const salary = yield* income(book);
      yield* s.call("set_carryover", { book, month, category: salary, carryover: true });
      const budget = yield* s.call("get_budget", { book, month, count: 1 });
      const row = present(budget.months[0]).categories.find((category) => category.id === salary);
      expect(present(row).carryover).toBe(true);
    }),
  );

  it.effect("takes an amount again once the book is a tracking budget", () =>
    Effect.gen(function* takesAnAmountAgainOnceThe() {
      const { book } = yield* setup();
      const salary = yield* income(book);
      yield* s.call("update_book", { book, budgetType: "tracking" });
      yield* s.call("set_budget", { book, month, category: salary, amount: 300_000 });
      const budget = yield* s.call("get_budget", { book, month, count: 1 });
      expect(trackingOf(budget.months[0]).budgetedIncome).toBe(300_000);
    }),
  );
});

describe("budget actions", () => {
  it.effect("change only the month they are applied to", () =>
    Effect.gen(function* changeOnlyTheMonthTheyAre() {
      const { book, food, other, budgeted } = yield* setup();
      yield* s.call("apply_budget_action", { book, month, action: "average-3" });
      expect(yield* budgeted(present(food).id)).toEqual([
        10_000, 10_000, 10_000, 10_000, 3000, 10_000, 10_000,
      ]);
      expect(yield* budgeted(present(other).id)).toEqual([
        10_000, 10_000, 10_000, 10_000, 0, 10_000, 10_000,
      ]);
    }),
  );

  it.effect("change only the category given", () =>
    Effect.gen(function* changeOnlyTheCategoryGiven() {
      const { book, food, other, budgeted } = yield* setup();

      for (const action of ["set-zero", "average-6", "copy-last", "set-to-spent"] as const) {
        yield* s.call("apply_budget_action", { book, month, action, category: present(food).id });
        expect(yield* budgeted(present(other).id)).toEqual(Array.from({ length: 7 }, () => 10_000));
      }

      yield* s.call("apply_budget_action", {
        book,
        month,
        action: "average-3",
        category: present(food).id,
      });
      expect((yield* budgeted(present(food).id))[4]).toBe(3000);
    }),
  );

  it.effect("copy to the rest of the year only from the month on", () =>
    Effect.gen(function* copyToTheRestOfThe() {
      const { book, food, budgeted } = yield* setup();
      yield* s.call("set_budget", { book, month, category: present(food).id, amount: 5000 });
      yield* s.call("apply_budget_action", {
        book,
        month,
        action: "copy-until-year-end",
        category: present(food).id,
      });
      const year = month.slice(0, 4);

      const expected = Array.from({ length: 7 }, (_, i) => {
        const at = addMonths(month, i - 4);

        return at >= month && at.slice(0, 4) === year ? 5000 : 10_000;
      });

      expect(yield* budgeted(present(food).id)).toEqual(expected);
    }),
  );
});
