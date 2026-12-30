import { Effect } from "effect";
import { beforeEach, describe, expect, it } from "@effect/vitest";
import { scratch, present } from "./helpers.ts";
import type { Overrides, Scratch } from "./helpers.ts";

let s: Scratch;

beforeEach(() =>
  Effect.gen(function* setUp() {
    s = yield* scratch;
  }),
);

const setup = Effect.fnUntraced(function* setup() {
  const book = (yield* s.call("create_book", { name: "Budget records" })).id;
  const groups = yield* s.call("list_categories", { book });

  const category = (name: string) =>
    groups.flatMap((g) => g.categories).find((c) => c.name === name);

  const checking = yield* s.call("create_account", {
    book,
    name: "Checking",
    balance: 100_000,
    date: "2026-06-01",
  });

  const card = yield* s.call("create_account", { book, name: "Visa", type: "liability" });

  const brokerage = yield* s.call("create_account", {
    book,
    name: "Brokerage",
    onBudget: false,
    balance: 500_000,
    date: "2026-06-01",
  });

  const add = (account: string, input: Overrides<"create_transaction", "account" | "date">) =>
    s.call("create_transaction", { book, account, date: "2026-06-10", ...input });

  return {
    book,
    food: category("Food"),
    bills: category("Bills"),
    income: category("Income"),
    checking,
    card,
    brokerage,
    add,
  };
});

const spent = Effect.fnUntraced(function* spent(book: string, category: string) {
  const view = yield* s.call("get_budget", { book, month: "2026-06" });

  return present(present(view.months[0]).categories.find((c) => c.id === category)).spent;
});

describe("budget_transactions", () => {
  it.effect("lists what makes up a category's spent figure, and sums to it", () =>
    Effect.gen(function* listsWhatMakesUpACategory() {
      const { book, food, bills, checking, card, brokerage, add } = yield* setup();

      const plain = yield* add(checking.id, {
        amount: -4200,
        payee: "Grocer",
        category: present(food).id,
      });

      const split = yield* add(checking.id, {
        amount: -10_000,
        payee: "Market",
        splits: [
          { amount: -5500, category: present(food).id },
          { amount: -4500, category: present(bills).id },
        ],
      });

      const onCard = yield* add(card.id, {
        amount: -1800,
        payee: "Bakery",
        category: present(food).id,
      });

      const transfer = yield* add(checking.id, {
        amount: -20_000,
        transferAccount: brokerage.id,
        category: present(food).id,
      });

      yield* add(brokerage.id, { amount: -900, payee: "Off budget", category: present(food).id });
      yield* s.call("create_transaction", {
        book,
        account: checking.id,
        date: "2026-05-30",
        amount: -600,
        category: present(food).id,
      });

      const records = yield* s.call("budget_transactions", {
        book,
        category: present(food).id,
        month: "2026-06",
      });

      expect(
        yield* spent(book, present(food).id),
        "grocer, the split's food line, the card, the transfer",
      ).toBe(-4200 - 5500 - 1800 - 20_000);
      expect(records.total, "the rows sum to the budget's figure").toBe(
        yield* spent(book, present(food).id),
      );
      const counted = new Map(records.rows.map((r) => [r.row.transactionId, r.counted]));
      expect(new Set(counted.keys()), "not May, nor the off-budget purchase").toEqual(
        new Set([plain.id, split.id, onCard.id, transfer.id]),
      );
      expect(counted.get(split.id), "a split counts only its food line").toBe(-5500);

      const transferRow = present(
        records.rows.find((r) => r.row.transactionId === transfer.id),
      ).row;

      expect(transferRow.accountId, "a transfer shows from the budget side").toBe(checking.id);
    }),
  );

  it.effect("counts a parent's subcategories with it, and a group's every category", () =>
    Effect.gen(function* countsAParentSSubcategoriesWith() {
      const { book, food, bills, checking, add } = yield* setup();

      const fruit = yield* s.call("create_category", {
        book,
        name: "Fruit",
        parent: present(food).id,
      });

      const apples = yield* s.call("create_category", { book, name: "Apples", parent: fruit.id });

      const own = yield* add(checking.id, {
        amount: -1000,
        payee: "Grocer",
        category: present(food).id,
      });

      const child = yield* add(checking.id, { amount: -300, payee: "Stall", category: fruit.id });

      const grandchild = yield* add(checking.id, {
        amount: -200,
        payee: "Orchard",
        category: apples.id,
      });

      const split = yield* add(checking.id, {
        amount: -900,
        payee: "Market",
        splits: [
          { amount: -400, category: fruit.id },
          { amount: -500, category: present(bills).id },
        ],
      });

      const {
        months: [view],
      } = yield* s.call("get_budget", { book, month: "2026-06" });

      const parent = yield* s.call("budget_transactions", {
        book,
        category: present(food).id,
        month: "2026-06",
      });

      expect(
        present(present(view).categories.find((c) => c.id === present(food).id)).total.spent,
        "food, fruit, apples and the split's fruit line",
      ).toBe(-1000 - 300 - 200 - 400);
      expect(parent.total, "a parent sums to its rolled-up total").toBe(
        present(present(view).categories.find((c) => c.id === present(food).id)).total.spent,
      );
      expect(new Set(parent.rows.map((r) => r.row.transactionId))).toEqual(
        new Set([own.id, child.id, grandchild.id, split.id]),
      );

      const middle = yield* s.call("budget_transactions", {
        book,
        category: fruit.id,
        month: "2026-06",
      });

      expect(middle.total, "a middle category leaves out its parent").toBe(-300 - 200 - 400);

      const group = yield* s.call("budget_transactions", {
        book,
        group: present(food).groupId,
        month: "2026-06",
      });

      expect(group.total, "a group sums to its spent figure").toBe(
        present(present(view).groups.find((g) => g.id === present(food).groupId)).spent,
      );
      expect(
        present(group.rows.find((r) => r.row.transactionId === split.id)).counted,
        "both split lines are in the group",
      ).toBe(-900);
      expect((yield* s.fails("budget_transactions", { book, month: "2026-06" }))._tag).toBe(
        "InvalidRequest",
      );
    }),
  );

  it.effect("lists income a category received, positive", () =>
    Effect.gen(function* listsIncomeACategoryReceivedPositive() {
      const { book, income, checking, add } = yield* setup();
      yield* add(checking.id, { amount: 300_000, payee: "Employer", category: present(income).id });

      const records = yield* s.call("budget_transactions", {
        book,
        category: present(income).id,
        month: "2026-06",
      });

      expect(records.total).toBe(300_000);
      expect(records.total).toBe(yield* spent(book, present(income).id));
    }),
  );
});
