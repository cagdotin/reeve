import { Effect } from "effect";
import { currentMonth, firstDay, prevMonth } from "@reeve/contract/rules";
import { beforeEach, describe, expect, it } from "@effect/vitest";
import { scratch, present, envelopeOf } from "./helpers.ts";
import type { Scratch } from "./helpers.ts";

let s: Scratch;

beforeEach(() =>
  Effect.gen(function* setUp() {
    s = yield* scratch;
  }),
);

const month = currentMonth();

const day = firstDay(month);

const setup = Effect.fnUntraced(function* setup() {
  const book = yield* s.call("create_book", { name: "Test" });
  const groups = yield* s.call("list_categories", { book: book.id });
  const food = present(groups[0]).categories.find((c) => c.name === "Food");
  const bills = present(groups[0]).categories.find((c) => c.name === "Bills");
  const income = present(groups.find((g) => g.isIncome)).categories[0];

  const checking = yield* s.call("create_account", {
    book: book.id,
    name: "Checking",
    balance: 100_000,
    date: day,
  });

  return { book: book.id, food, bills, income, checking };
});

describe("ledger", () => {
  it.effect("creates a book with Actual's default categories", () =>
    Effect.gen(function* createsABookWithActualS() {
      const book = yield* s.call("create_book", { name: "Household" });
      expect(book.id).toBe("household");
      const groups = yield* s.call("list_categories", { book: "household" });
      expect(groups.map((g) => g.name)).toEqual([
        "Usual Expenses",
        "Investments and Savings",
        "Income",
      ]);
      expect((yield* s.call("list_books")).map((b) => b.id)).toEqual(["household"]);
    }),
  );

  it.effect("writes balanced postings and keeps balances", () =>
    Effect.gen(function* writesBalancedPostingsAndKeepsBalances() {
      const { book, food, checking } = yield* setup();

      const tx = yield* s.call("create_transaction", {
        book,
        date: day,
        account: checking.id,
        amount: -4250,
        payee: "Grocer",
        category: present(food).id,
      });

      expect(tx.postings.map((p) => p.amount)).toEqual([-4250, 4250]);
      const [account] = yield* s.call("list_accounts", { book });
      expect(present(account).balance).toBe(100_000 - 4250);
      const page = yield* s.call("list_transactions", { book, account: checking.id });
      expect(present(page.rows[0]).counterpart).toEqual({
        kind: "category",
        id: present(food).id,
        name: "Food",
      });
      expect(present(page.rows[0]).balance).toBe(95_750);
      expect(present(page.rows[1]).balance).toBe(100_000);
    }),
  );

  it.effect("refuses postings that do not balance", () =>
    Effect.gen(function* refusesPostingsThatDoNotBalance() {
      const { book, food, checking } = yield* setup();

      const error = yield* s.fails("create_journal_entry", {
        book,
        date: day,
        postings: [
          { account: checking.id, amount: -1 },
          { account: present(food).id, amount: 2 },
        ],
      });

      expect(error._tag).toBe("InvalidRequest");
    }),
  );

  it.effect("splits and transfers", () =>
    Effect.gen(function* splitsAndTransfers() {
      const { book, food, bills, checking } = yield* setup();
      const savings = yield* s.call("create_account", { book, name: "Savings" });

      const split = yield* s.call("create_transaction", {
        book,
        date: day,
        account: checking.id,
        amount: -12_000,
        splits: [
          { category: present(food).id, amount: -8000 },
          { transferAccount: savings.id, amount: -4000 },
        ],
      });

      expect(split.postings).toHaveLength(3);
      const { rows } = yield* s.call("list_transactions", { book, account: savings.id });
      expect(present(rows[0]).amount).toBe(4000);
      expect(present(rows[0]).counterpart.kind).toBe("split");

      const edited = yield* s.call("update_transaction", {
        book,
        id: split.id,
        account: checking.id,
        category: present(bills).id,
      });

      expect(edited.postings.map((p) => p.amount)).toEqual([-12_000, 12_000]);
    }),
  );

  it.effect("undoes and redoes", () =>
    Effect.gen(function* undoesAndRedoes() {
      const { book, food, checking } = yield* setup();
      yield* s.call("create_transaction", {
        book,
        date: day,
        account: checking.id,
        amount: -500,
        category: present(food).id,
      });
      expect(present((yield* s.call("list_accounts", { book }))[0]).balance).toBe(99_500);
      expect((yield* s.call("undo", { book })).done).toBe(true);
      expect(present((yield* s.call("list_accounts", { book }))[0]).balance).toBe(100_000);
      expect((yield* s.call("redo", { book })).done).toBe(true);
      expect(present((yield* s.call("list_accounts", { book }))[0]).balance).toBe(99_500);
    }),
  );
});

describe("envelope budget", () => {
  it.effect("puts opening balances in To Budget and subtracts what is assigned", () =>
    Effect.gen(function* putsOpeningBalancesInToBudget() {
      const { book, food } = yield* setup();
      yield* s.call("set_budget", { book, month, category: present(food).id, amount: 30_000 });
      const view = yield* s.call("get_budget", { book, month });
      const summary = envelopeOf(view.months[0]);
      expect(summary.income).toBe(100_000);
      expect(summary.totalBudgeted).toBe(-30_000);
      expect(summary.toBudget).toBe(70_000);
    }),
  );

  it.effect("takes overspending out of next month's To Budget unless it rolls over", () =>
    Effect.gen(function* takesOverspendingOutOfNextMonth() {
      const { book, food, checking } = yield* setup();
      const last = prevMonth(month);
      yield* s.call("create_transaction", {
        book,
        date: firstDay(last),
        account: checking.id,
        amount: -100_000,
        payee: "x",
        category: present(food).id,
      });
      let view = yield* s.call("get_budget", { book, month: last, count: 2 });
      const [before, after] = view.months;
      expect(
        present(present(before).categories.find((c) => c.id === present(food).id)).balance,
        "The opening balance and the spending both fall in the months they are dated.",
      ).toBe(-100_000);
      expect(envelopeOf(after).lastMonthOverspent).toBe(-100_000);
      expect(
        present(present(after).categories.find((c) => c.id === present(food).id)).balance,
      ).toBe(0);
      yield* s.call("set_carryover", {
        book,
        month: last,
        category: present(food).id,
        carryover: true,
      });
      view = yield* s.call("get_budget", { book, month, count: 1 });
      expect(envelopeOf(view.months[0]).lastMonthOverspent).toBe(0);
      expect(
        present(present(view.months[0]).categories.find((c) => c.id === present(food).id)).balance,
      ).toBe(-100_000);
    }),
  );

  it.effect("holds for next month and moves money", () =>
    Effect.gen(function* holdsForNextMonthAndMoves() {
      const { book, food, bills } = yield* setup();
      yield* s.call("hold_for_next_month", { book, month, amount: 999_999 });
      const summary = envelopeOf((yield* s.call("get_budget", { book, month })).months[0]);
      expect(summary.hold).toBe(100_000);
      expect(summary.toBudget).toBe(0);
      yield* s.call("reset_hold", { book, month });
      yield* s.call("set_budget", { book, month, category: present(food).id, amount: 5000 });
      yield* s.call("move_budget", {
        book,
        month,
        from: present(food).id,
        to: present(bills).id,
        amount: 2000,
      });
      const view = yield* s.call("get_budget", { book, month });
      expect(
        present(present(view.months[0]).categories.find((c) => c.id === present(bills).id))
          .budgeted,
      ).toBe(2000);
      expect(present(view.months[0]).note).toContain("Reassigned 20.00 from Food → Bills");
    }),
  );

  it.effect("counts a categorized transfer to an off-budget account against the category", () =>
    Effect.gen(function* countsACategorizedTransferToAn() {
      const { book, food, checking } = yield* setup();
      const invest = yield* s.call("create_account", { book, name: "Brokerage", onBudget: false });
      yield* s.call("create_transaction", {
        book,
        date: day,
        account: checking.id,
        amount: -10_000,
        transferAccount: invest.id,
        category: present(food).id,
      });
      const view = yield* s.call("get_budget", { book, month });
      expect(
        present(present(view.months[0]).categories.find((c) => c.id === present(food).id)).spent,
      ).toBe(-10_000);
      expect(present(view.months[0]).summary.income).toBe(100_000);
    }),
  );
});
