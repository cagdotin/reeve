import { Effect } from "effect";
import { addDays, addMonths, currentMonth, today } from "@reeve/contract/rules";
import { beforeEach, describe, expect, it } from "@effect/vitest";
import { scratch, present } from "./helpers.ts";
import type { Scratch } from "./helpers.ts";

let env: Scratch;

let call: Scratch["call"];

beforeEach(() =>
  Effect.gen(function* setUp() {
    env = yield* scratch;
    call = env.call;
  }),
);

const month = currentMonth();

const day = (monthsAgo: number, dayOfMonth = 10) =>
  `${addMonths(month, -monthsAgo)}-${String(dayOfMonth).padStart(2, "0")}`;

const category = Effect.fnUntraced(function* category(index = 0, income = false) {
  const groups = yield* call("list_categories", {});

  return present(
    groups.filter((group) => group.isIncome === income).flatMap((g) => g.categories)[index],
  ).id;
});

const changeOf = (row: { in: number; out: number; transfers: number; opening: number }) =>
  row.in - row.out + row.transfers + row.opening;

describe("account_activity", () => {
  it.effect("counts money in and out from category lines, so transfers are not spending", () =>
    Effect.gen(function* countsMoneyInAndOutFrom() {
      const checking = yield* call("create_account", { name: "Checking", balance: 100_000 });
      const savings = yield* call("create_account", { name: "Savings" });
      const food = yield* category();
      const salary = yield* category(0, true);
      const date = day(0, 1);
      yield* call("create_transaction", {
        account: checking.id,
        date,
        amount: -2000,
        category: food,
      });
      yield* call("create_transaction", {
        account: checking.id,
        date,
        amount: 5000,
        category: salary,
      });
      yield* call("create_transaction", {
        account: checking.id,
        date,
        amount: -30_000,
        transferAccount: savings.id,
      });

      const activity = yield* call("account_activity", { account: checking.id });
      expect(activity.period).toMatchObject({ in: 5000, out: 2000, transfers: -30_000 });
      expect(activity.period.opening).toBe(100_000);
      expect(activity.categories.map((each) => each.id)).toEqual([food]);

      const receiving = yield* call("account_activity", { account: savings.id });
      expect(receiving.period).toMatchObject({ in: 0, out: 0, transfers: 30_000 });
    }),
  );

  it.effect(
    "a transfer inside the scope nets to nothing, and the months add up to the balance",
    () =>
      Effect.gen(function* aTransferInsideTheScopeNets() {
        const checking = yield* call("create_account", {
          name: "Checking",
          balance: 100_000,
          date: day(2),
        });

        const savings = yield* call("create_account", { name: "Savings", balance: 20_000 });
        yield* call("create_transaction", {
          account: checking.id,
          date: day(1),
          amount: -30_000,
          transferAccount: savings.id,
        });
        yield* call("create_transaction", {
          account: savings.id,
          date: day(0, 1),
          amount: -1000,
          category: yield* category(),
        });

        const all = yield* call("account_activity", {});
        expect(all.period.transfers).toBe(0);
        expect(present(all.months.at(-1)).balance).toBe(119_000);

        for (const row of all.months) {
          expect(row.transfers).toBe(0);
        }

        const accounts = yield* call("list_accounts", {});
        expect(present(all.months.at(-1)).balance).toBe(
          accounts.reduce((sum, each) => sum + each.balance, 0),
        );

        const one = yield* call("account_activity", { account: checking.id });
        expect(present(one.months.at(-2)).balance).toBe(70_000);
        let running = 0;

        for (const row of one.months) {
          running += changeOf(row);
          expect(row.balance).toBe(running);
        }
      }),
  );

  it.effect(
    "keeps a liability's sign: owing is negative, a purchase is out, a payment is a transfer",
    () =>
      Effect.gen(function* keepsALiabilitySSignOwing() {
        const checking = yield* call("create_account", { name: "Checking", balance: 100_000 });
        const card = yield* call("create_account", { name: "Visa", type: "liability" });
        const food = yield* category();
        const date = day(0, 1);
        yield* call("create_transaction", {
          account: card.id,
          date,
          amount: -6000,
          category: food,
        });
        yield* call("create_transaction", { account: card.id, date, amount: 1000, category: food });
        yield* call("create_transaction", {
          account: checking.id,
          date,
          amount: -2000,
          transferAccount: card.id,
        });

        const activity = yield* call("account_activity", { account: card.id });
        expect(present(activity.months.at(-1)).balance).toBe(-3000);
        expect(activity.period).toMatchObject({ in: 1000, out: 6000, transfers: 2000 });
        expect(present(activity.categories[0]).amount).toBe(5000);
      }),
  );

  it.effect(
    "gives a split's category lines to the account paying, not to one receiving a transfer",
    () =>
      Effect.gen(function* givesASplitSCategoryLines() {
        const checking = yield* call("create_account", { name: "Checking", balance: 100_000 });
        const savings = yield* call("create_account", { name: "Savings" });
        yield* call("create_transaction", {
          account: checking.id,
          date: day(0, 1),
          amount: -10_000,
          splits: [
            { category: yield* category(), amount: -6000 },
            { transferAccount: savings.id, amount: -4000 },
          ],
        });
        const paying = yield* call("account_activity", { account: checking.id });
        expect(paying.period).toMatchObject({ out: 6000, transfers: -4000 });
        const receiving = yield* call("account_activity", { account: savings.id });
        expect(receiving.period).toMatchObject({ in: 0, out: 0, transfers: 4000 });
        expect(receiving.categories).toEqual([]);
      }),
  );

  it.effect(
    "counts both directions of a split: a paycheck's tax is out, and no transfer appears",
    () =>
      Effect.gen(function* countsBothDirectionsOfASplit() {
        const checking = yield* call("create_account", { name: "Checking" });
        const salary = yield* category(0, true);
        const tax = yield* category(0);
        yield* call("create_transaction", {
          account: checking.id,
          date: day(0, 1),
          amount: 80_000,
          splits: [
            { category: salary, amount: 100_000 },
            { category: tax, amount: -20_000 },
          ],
        });
        const activity = yield* call("account_activity", { account: checking.id });
        expect(activity.period).toMatchObject({ in: 100_000, out: 20_000, transfers: 0 });
        expect(activity.categories.map((row) => [row.id, row.amount])).toEqual([[tax, 20_000]]);
      }),
  );

  it.effect("counts both directions of a receipt, and nets a refund out of the ranking", () =>
    Effect.gen(function* countsBothDirectionsOfAReceipt() {
      const checking = yield* call("create_account", { name: "Checking" });
      const food = yield* category(0);
      const general = yield* category(1);
      yield* call("create_transaction", {
        account: checking.id,
        date: day(0, 1),
        amount: -8000,
        splits: [
          { category: food, amount: -10_000 },
          { category: general, amount: 2000 },
        ],
      });
      yield* call("create_transaction", {
        account: checking.id,
        date: day(0, 2),
        amount: -3000,
        splits: [
          { category: food, amount: -4000 },
          { category: food, amount: 1000 },
        ],
      });
      const activity = yield* call("account_activity", { account: checking.id });
      expect(activity.period).toMatchObject({ in: 3000, out: 14_000, transfers: 0 });
      expect(activity.categories.map((row) => [row.id, row.amount])).toEqual([[food, 13_000]]);
    }),
  );

  it.effect("keeps a two-way split with a transfer on the account paying", () =>
    Effect.gen(function* keepsATwoWaySplitWith() {
      const checking = yield* call("create_account", { name: "Checking" });
      const savings = yield* call("create_account", { name: "Savings" });
      yield* call("create_transaction", {
        account: checking.id,
        date: day(0, 1),
        amount: -10_000,
        splits: [
          { category: yield* category(0), amount: -8000 },
          { category: yield* category(1), amount: 2000 },
          { transferAccount: savings.id, amount: -4000 },
        ],
      });
      const paying = yield* call("account_activity", { account: checking.id });
      expect(paying.period).toMatchObject({ in: 2000, out: 8000, transfers: -4000 });
      const receiving = yield* call("account_activity", { account: savings.id });
      expect(receiving.period).toMatchObject({ in: 0, out: 0, transfers: 4000 });
    }),
  );

  it.effect("ranks a period against the one before, and narrows to a month", () =>
    Effect.gen(function* ranksAPeriodAgainstTheOne() {
      const checking = yield* call("create_account", { name: "Checking", balance: 100_000 });
      const food = yield* category(0);
      const fun = yield* category(1);

      const spend = (date: string, amount: number, id: string, payee: string) =>
        call("create_transaction", { account: checking.id, date, amount, category: id, payee });

      yield* spend(day(3), -1000, food, "Grocer");
      yield* spend(day(1), -4000, food, "Grocer");
      yield* spend(day(0, 1), -3000, fun, "Cinema");

      const range = yield* call("account_activity", { account: checking.id, months: 2 });
      expect(range.months.map((row) => row.month)).toEqual([addMonths(month, -1), month]);
      expect(range.period).toMatchObject({ from: addMonths(month, -1), to: month, out: 7000 });
      expect(present(range.period.previous).out).toBe(1000);
      expect(range.categories.map((row) => [row.id, row.amount, row.previous])).toEqual([
        [food, 4000, 1000],
        [fun, 3000, 0],
      ]);
      expect(range.payees.map((row) => row.name)).toEqual(["Grocer", "Cinema"]);

      const focus = yield* call("account_activity", {
        account: checking.id,
        months: 2,
        month: addMonths(month, -1),
      });

      expect(focus.months).toHaveLength(2);
      expect(focus.period).toMatchObject({ out: 4000, from: addMonths(month, -1) });
      expect(present(focus.period.previous).out).toBe(0);

      const allTime = yield* call("account_activity", { account: checking.id });
      expect(allTime.period.previous).toBeNull();
    }),
  );

  it.effect("has no previous period when the account is younger than it", () =>
    Effect.gen(function* hasNoPreviousPeriodWhenThe() {
      const checking = yield* call("create_account", { name: "Checking", date: day(1) });
      yield* call("create_transaction", {
        account: checking.id,
        date: day(0, 1),
        amount: -500,
        category: yield* category(),
      });
      const activity = yield* call("account_activity", { account: checking.id, months: 12 });
      expect(activity.period.previous).toBeNull();
      expect(present(activity.months[0]).month).toBe(month);
    }),
  );

  it.effect("counts what needs tidying as the register would filter it", () =>
    Effect.gen(function* countsWhatNeedsTidyingAsThe() {
      const checking = yield* call("create_account", {
        name: "Checking",
        balance: 100_000,
        date: day(3),
      });

      const brokerage = yield* call("create_account", { name: "Brokerage", onBudget: false });
      const old = addDays(today(), -40);
      const recent = addDays(today(), -30);
      yield* call("create_transaction", { account: checking.id, date: old, amount: -100 });
      yield* call("create_transaction", { account: checking.id, date: recent, amount: -200 });
      yield* call("create_transaction", { account: brokerage.id, date: old, amount: -300 });

      const activity = yield* call("account_activity", { account: checking.id });

      const uncategorized = yield* call("list_transactions", {
        account: checking.id,
        uncategorized: true,
      });

      expect(activity.attention.uncategorized).toBe(uncategorized.total);
      expect(activity.attention.uncategorized).toBe(2);

      const stale = yield* call("list_transactions", {
        account: checking.id,
        status: ["uncleared"],
        to: addDays(today(), -31),
      });

      expect(activity.attention.oldUncleared).toBe(stale.total);
      expect(activity.attention.lastReconciled).toBeNull();

      const offBudget = yield* call("account_activity", { account: brokerage.id });
      expect(offBudget.attention.uncategorized).toBe(0);

      yield* call("update_transactions", {
        ids: stale.rows.map((row) => row.transactionId),
        account: checking.id,
        cleared: true,
      });
      const balance = (yield* call("list_accounts", {})).find((a) => a.id === checking.id);
      yield* call("reconcile_account", {
        id: checking.id,
        balance: present(balance).cleared,
        date: today(),
      });
      const after = yield* call("account_activity", { account: checking.id });
      expect(after.attention.oldUncleared).toBe(0);
      expect(after.attention.lastReconciled).toBe(old);
      expect(after.attention.toReconcile).toBe(0);
    }),
  );

  it.effect(
    "is the uncategorized queue when asked: its rows and nothing else, on budget accounts",
    () =>
      Effect.gen(function* isTheUncategorizedQueueWhenAsked() {
        const checking = yield* call("create_account", { name: "Checking", balance: 100_000 });
        const brokerage = yield* call("create_account", { name: "Brokerage", onBudget: false });
        const date = day(0, 1);
        yield* call("create_transaction", {
          account: checking.id,
          date,
          amount: -700,
          payee: "Shop",
        });
        yield* call("create_transaction", {
          account: checking.id,
          date,
          amount: 300,
          payee: "Shop",
        });
        yield* call("create_transaction", { account: brokerage.id, date, amount: -900 });
        yield* call("create_transaction", {
          account: checking.id,
          date,
          amount: -5000,
          category: yield* category(),
        });

        const queue = yield* call("account_activity", { uncategorized: true });
        const rows = yield* call("list_transactions", { uncategorized: true });
        expect(present(queue.months.at(-1)).balance).toBeNull();
        expect(queue.period).toMatchObject({ in: 300, out: 700, count: rows.total, transfers: 0 });
        expect(queue.payees.map((row) => [row.name, row.count])).toEqual([["Shop", 2]]);
        expect(queue.accounts.map((row) => [row.name, row.count])).toEqual([["Checking", 2]]);
      }),
  );

  it.effect(
    "projects from schedules without counting missed ones, and cancels transfers in scope",
    () =>
      Effect.gen(function* projectsFromSchedulesWithoutCountingMissed() {
        const checking = yield* call("create_account", { name: "Checking", balance: 100_000 });
        const savings = yield* call("create_account", { name: "Savings" });
        const next = addMonths(month, 1);
        yield* call("create_schedule", {
          name: "Rent",
          account: checking.id,
          amount: -50_000,
          amountOp: "is",
          date: `${next}-05`,
          dateOp: "is",
        });
        yield* call("create_schedule", {
          name: "Old bill",
          account: checking.id,
          amount: -9900,
          amountOp: "is",
          date: addDays(today(), -5),
          dateOp: "is",
        });

        const activity = yield* call("account_activity", { account: checking.id });
        expect(activity.attention.missedSchedules).toBe(1);
        expect(activity.projection.map((row) => [row.month, row.balance])).toEqual([
          [month, 100_000],
          [next, 50_000],
          [addMonths(month, 2), 50_000],
        ]);
        expect(present(activity.projection[1]).scheduled).toBe(-50_000);

        const none = yield* call("account_activity", { account: savings.id });
        expect(none.projection).toEqual([]);
        expect(none.attention.missedSchedules).toBe(0);
      }),
  );

  it.effect("leaves a closed account's schedules out, except on that account's own page", () =>
    Effect.gen(function* leavesAClosedAccountSSchedules() {
      const checking = yield* call("create_account", { name: "Checking", balance: 100_000 });
      const old = yield* call("create_account", { name: "Old", balance: 1000 });
      yield* call("create_schedule", {
        name: "Old salary",
        account: old.id,
        amount: 7000,
        amountOp: "is",
        date: `${addMonths(month, 1)}-05`,
        dateOp: "is",
      });
      yield* call("create_schedule", {
        name: "Old missed",
        account: old.id,
        amount: -500,
        amountOp: "is",
        date: addDays(today(), -5),
        dateOp: "is",
      });
      yield* call("close_account", { id: old.id, transferAccount: checking.id });

      const all = yield* call("account_activity", {});
      expect(all.projection).toEqual([]);
      expect(all.attention.missedSchedules).toBe(0);
      const own = yield* call("account_activity", { account: old.id });
      expect(present(own.projection[1]).scheduled).toBe(7000);
      expect(own.attention.missedSchedules).toBe(1);
    }),
  );

  it.effect("the queue's money covers every row it counts, future-dated ones too", () =>
    Effect.gen(function* theQueueSMoneyCoversEvery() {
      const checking = yield* call("create_account", { name: "Checking", balance: 100_000 });
      const date = day(0, 1);
      yield* call("create_transaction", {
        account: checking.id,
        date,
        amount: -1000,
        payee: "Now",
      });
      yield* call("create_transaction", {
        account: checking.id,
        date: `${addMonths(month, 1)}-01`,
        amount: -2000,
        payee: "Next",
      });
      const queue = yield* call("account_activity", { uncategorized: true });
      expect(queue.months.reduce((sum: number, row: any) => sum + row.count, 0)).toBe(2);
      expect(queue.period).toMatchObject({ out: 3000, count: 2 });
      expect(queue.payees.map((row) => row.name).toSorted()).toEqual(["Next", "Now"]);
      expect(present(queue.accounts[0]).count).toBe(2);
    }),
  );

  it.effect("charts an account whose only row is far in the future", () =>
    Effect.gen(function* chartsAnAccountWhoseOnlyRow() {
      const checking = yield* call("create_account", { name: "Checking" });
      const far = addMonths(month, 30);
      yield* call("create_transaction", {
        account: checking.id,
        date: `${far}-05`,
        amount: -2500,
        category: yield* category(),
      });
      const activity = yield* call("account_activity", { account: checking.id, months: 12 });
      expect(activity.months.length).toBeGreaterThan(0);
      expect(activity.months.at(-1)).toMatchObject({ month: far, balance: -2500 });

      const queue = yield* call("create_transaction", {
        account: checking.id,
        date: `${addMonths(month, 40)}-05`,
        amount: -100,
      });

      expect(queue.id).toBeTruthy();
      const waiting = yield* call("account_activity", { uncategorized: true });
      expect(waiting.months.reduce((sum: number, row: any) => sum + row.count, 0)).toBe(1);
      expect(waiting.period).toMatchObject({ out: 100, count: 1 });
    }),
  );

  it.effect("answers for an empty scope, and refuses an unknown account", () =>
    Effect.gen(function* answersForAnEmptyScopeAnd() {
      const empty = yield* call("account_activity", {});
      expect(empty.months).toEqual([]);
      expect(empty.earliest).toBeNull();
      expect(empty.period).toMatchObject({ from: null, to: null, in: 0 });
      const error = yield* env.fails("account_activity", { account: "nope" });
      expect(String(error._tag ?? error)).toMatch(/NotFound/);
    }),
  );
});

describe("update_transactions", () => {
  it.effect("categorizes rows of several accounts in one undo step", () =>
    Effect.gen(function* categorizesRowsOfSeveralAccountsIn() {
      const one = yield* call("create_account", { name: "One" });
      const two = yield* call("create_account", { name: "Two" });
      const date = day(0, 1);
      const first = yield* call("create_transaction", { account: one.id, date, amount: -100 });
      const second = yield* call("create_transaction", { account: two.id, date, amount: -200 });
      const third = yield* call("create_transaction", { account: two.id, date, amount: -300 });
      const food = yield* category();
      yield* call("update_transactions", {
        ids: [first.id, second.id, third.id],
        category: food,
        accountOf: [
          { id: first.id, account: one.id },
          { id: second.id, account: two.id },
          { id: third.id, account: two.id },
        ],
      });
      const waiting = () => call("list_transactions", { uncategorized: true });
      expect((yield* waiting()).total).toBe(0);
      yield* call("undo", {});
      expect((yield* waiting()).total).toBe(3);
    }),
  );
});
