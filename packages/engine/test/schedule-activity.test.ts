import { Effect } from "effect";
import { DatabaseSync } from "node:sqlite";
import { vi } from "vitest";
import { afterEach, beforeEach, describe, expect, it } from "@effect/vitest";
import { localNoon, scratch, present } from "./helpers.ts";
import type { BookInput, RuleAction, Scratch } from "./helpers.ts";

describe("`schedule_activity` on 2024-06-10: what is coming, what it costs, and what charges show.", () => {
  let s: Scratch;

  let book: string;

  let checking: string;

  type ScheduleDraft = Omit<BookInput<"create_schedule">, "account" | "amountOp"> &
    Partial<Pick<BookInput<"create_schedule">, "account" | "amountOp">>;

  const schedule = (input: ScheduleDraft) =>
    s.call("create_schedule", { book, account: checking, amountOp: "is", ...input });

  const spend = (date: string, amount: number, payee = "Landlord", account = checking) =>
    s.call("create_transaction", { book, account, date, amount, payee });

  const activity = Effect.fnUntraced(function* activity(input: Record<string, unknown> = {}) {
    return yield* s.call("schedule_activity", { book, ...input });
  });

  const row = Effect.fnUntraced(function* row(id: string) {
    return (yield* activity()).schedules.find((each: { id: string }) => each.id === id);
  });

  const link = (id: string, transaction: string) => {
    const db = new DatabaseSync(s.path.join(s.home, "books", `${book}.sqlite`));

    try {
      db.prepare("UPDATE transactions SET schedule_id = ? WHERE id = ?").run(id, transaction);
    } finally {
      db.close();
    }
  };

  beforeEach(() =>
    Effect.gen(function* setUp() {
      vi.useFakeTimers({ toFake: ["Date"] });
      vi.setSystemTime(localNoon("2024-06-10"));
      s = yield* scratch;
      book = (yield* s.call("create_book", { name: "Test" })).id;
      checking = (yield* s.call("create_account", { book, name: "Checking" })).id;
    }),
  );

  afterEach(() => {
    vi.useRealTimers();
  });

  describe("what it costs a month", () => {
    it.effect("normalizes each frequency, a yearly bill being one twelfth", () =>
      Effect.gen(function* normalizesEachFrequencyAYearlyBill() {
        const cost = Effect.fnUntraced(function* cost(input: Omit<ScheduleDraft, "date">) {
          return present(yield* row((yield* schedule({ date: "2024-06-20", ...input })).id))
            .monthly;
        });

        expect(yield* cost({ name: "m", amount: -1000, frequency: "monthly" })).toBe(-1000);
        expect(yield* cost({ name: "y", amount: -12_000, frequency: "yearly" })).toBe(-1000);
        expect(yield* cost({ name: "q", amount: -3000, frequency: "monthly", interval: 3 })).toBe(
          -1000,
        );
        expect(yield* cost({ name: "w", amount: -1200, frequency: "weekly", interval: 2 })).toBe(
          -2600,
        );
        expect(
          yield* cost({
            name: "t",
            amount: -500,
            frequency: "monthly",
            patterns: [
              { type: "day", value: 1 },
              { type: "day", value: 15 },
            ],
          }),
        ).toBe(-1000);
        expect(yield* cost({ name: "pay", amount: 5000, frequency: "monthly" })).toBe(5000);
      }),
    );

    it.effect(
      "counts the middle of a range, and nothing for a one-off or a completed schedule",
      () =>
        Effect.gen(function* countsTheMiddleOfARange() {
          const range = yield* schedule({
            amount: -1000,
            amountOp: "isbetween",
            amountTo: -2000,
            date: "2024-06-20",
            frequency: "monthly",
          });

          expect(yield* row(range.id)).toMatchObject({ expected: -1500, monthly: -1500 });
          const once = yield* schedule({ name: "once", amount: -900, date: "2024-06-20" });
          expect(present(yield* row(once.id)).monthly).toBe(0);

          const done = yield* schedule({
            name: "done",
            amount: -900,
            date: "2024-06-20",
            frequency: "monthly",
          });

          yield* s.call("complete_schedule", { book, id: done.id });
          expect(yield* row(done.id)).toMatchObject({ monthly: 0, occurrences: [] });
        }),
    );

    it.effect("is nothing once a recurrence has run out", () =>
      Effect.gen(function* isNothingOnceARecurrenceHas() {
        const ended = yield* schedule({
          amount: -900,
          date: "2024-01-05",
          frequency: "monthly",
          endMode: "on_date",
          endDate: "2024-03-05",
        });

        expect(yield* row(ended.id)).toMatchObject({ monthly: 0, endsOn: "2024-03-05" });
      }),
    );
  });

  describe("what it costs a month, honestly", () => {
    const cost = Effect.fnUntraced(function* cost(input: ScheduleDraft) {
      return present(yield* row((yield* schedule(input)).id)).monthly;
    });

    it.effect("still counts a bill whose next date is past the twelve months ahead", () =>
      Effect.gen(function* stillCountsABillWhoseNext() {
        expect(
          yield* cost({ name: "paid", amount: -1200, date: "2025-07-01", frequency: "yearly" }),
        ).toBe(-100);
        expect(
          yield* cost({
            name: "fourteen",
            amount: -1400,
            date: "2025-09-01",
            frequency: "monthly",
            interval: 14,
          }),
        ).toBe(-100);
        expect(
          yield* cost({
            name: "biennial",
            amount: -2400,
            date: "2026-01-01",
            frequency: "yearly",
            interval: 2,
          }),
        ).toBe(-100);
      }),
    );

    it.effect("counts a yearly bill just paid, whose next date moved a year on", () =>
      Effect.gen(function* countsAYearlyBillJustPaid() {
        const yearly = yield* schedule({
          name: "insurance",
          amount: -1200,
          date: "2024-06-10",
          frequency: "yearly",
        });

        yield* s.call("post_schedule_transaction", { book, id: yearly.id });
        expect(present(yield* row(yearly.id)).nextDate).toBe("2025-06-10");
        vi.setSystemTime(localNoon("2024-06-11"));
        expect(present(yield* row(yearly.id)).monthly).toBe(-100);
      }),
    );

    it.effect("is nothing when the last date is paid", () =>
      Effect.gen(function* isNothingWhenTheLastDate() {
        const last = yield* schedule({
          name: "last",
          amount: -1000,
          date: "2024-06-10",
          frequency: "monthly",
          endMode: "on_date",
          endDate: "2024-06-10",
        });

        const paid = yield* spend("2024-06-10", -1000);
        link(last.id, paid.id);
        expect(yield* row(last.id)).toMatchObject({ status: "paid", monthly: 0 });
      }),
    );

    it.effect("counts only the dates that happen: the 31st skips five months", () =>
      Effect.gen(function* countsOnlyTheDatesThatHappen() {
        expect(
          yield* cost({ name: "end", amount: -1200, date: "2024-07-31", frequency: "monthly" }),
        ).toBe(-700);
        expect(
          yield* cost({
            name: "pattern",
            amount: -1200,
            date: "2024-07-01",
            frequency: "monthly",
            patterns: [{ type: "day", value: 31 }],
          }),
        ).toBe(-700);
      }),
    );

    it.effect("counts a fifth Friday as the few months that have one", () =>
      Effect.gen(function* countsAFifthFridayAsThe() {
        const monthly = yield* cost({
          name: "fifth",
          amount: -1200,
          date: "2024-07-01",
          frequency: "monthly",
          patterns: [{ type: "FR", value: 5 }],
        });

        expect(monthly).toBeGreaterThan(-500);
        expect(monthly).toBeLessThan(-400);
      }),
    );

    it.effect("counts a leap day once every four years", () =>
      Effect.gen(function* countsALeapDayOnceEvery() {
        expect(
          yield* cost({ name: "leap", amount: -1200, date: "2028-02-29", frequency: "yearly" }),
        ).toBe(-25);
      }),
    );

    it.effect("counts two patterns that land on the same day once", () =>
      Effect.gen(function* countsTwoPatternsThatLandOn() {
        expect(
          yield* cost({
            name: "same",
            amount: -500,
            date: "2024-07-01",
            frequency: "monthly",
            patterns: [
              { type: "day", value: 1 },
              { type: "day", value: 1 },
            ],
          }),
        ).toBe(-500);
      }),
    );

    it.effect("keeps a closed account's schedule out of the totals", () =>
      Effect.gen(function* keepsAClosedAccountSSchedule() {
        const savings = (yield* s.call("create_account", { book, name: "Old" })).id;
        const before = yield* activity();

        const closed = yield* schedule({
          name: "gone",
          account: savings,
          amount: -1000,
          date: "2024-06-20",
          frequency: "monthly",
        });

        yield* spend("2024-06-01", -500, "Old shop", savings);
        yield* s.call("close_account", { book, id: savings, transferAccount: checking });
        const after = yield* activity();
        expect(after.months).toEqual(before.months);
        expect(after.schedules.find((each: { id: string }) => each.id === closed.id)).toMatchObject(
          {
            monthly: 0,
            occurrences: [],
          },
        );
      }),
    );
  });

  describe("saving from the editor", () => {
    const SAVE = { patterns: [], endMode: "never", skipWeekend: false, interval: 1 } as const;

    it.effect("keeps a missed date when the recurrence only gains its defaults", () =>
      Effect.gen(function* keepsAMissedDateWhenThe() {
        const bill = yield* schedule({
          name: "Rent",
          amount: -1000,
          date: "2024-06-20",
          frequency: "monthly",
          postsTransaction: false,
        });

        vi.setSystemTime(localNoon("2024-06-28"));
        expect(yield* row(bill.id)).toMatchObject({ nextDate: "2024-06-20", status: "missed" });
        yield* s.call("update_schedule", {
          book,
          id: bill.id,
          name: "Renamed",
          date: "2024-06-20",
          frequency: "monthly",
          ...SAVE,
        });
        expect(yield* row(bill.id)).toMatchObject({ nextDate: "2024-06-20", status: "missed" });
      }),
    );

    it.effect("moves the next date for a real change of recurrence", () =>
      Effect.gen(function* movesTheNextDateForA() {
        const bill = yield* schedule({
          name: "Rent",
          amount: -1000,
          date: "2024-06-20",
          frequency: "monthly",
        });

        vi.setSystemTime(localNoon("2024-06-28"));
        yield* s.call("update_schedule", {
          book,
          id: bill.id,
          date: "2024-06-20",
          frequency: "monthly",
          ...SAVE,
          interval: 2,
        });
        expect(present(yield* row(bill.id)).nextDate).toBe("2024-08-20");
      }),
    );

    it.effect("keeps actions the rules page added", () =>
      Effect.gen(function* keepsActionsTheRulesPageAdded() {
        const food = (yield* s.call("create_category_group", { book, name: "Living" })).id;
        const first = (yield* s.call("create_category", { book, name: "Food", groupId: food })).id;
        const second = (yield* s.call("create_category", { book, name: "Fun", groupId: food })).id;
        const bill = yield* schedule({ name: "Shop", amount: -1000, date: "2024-06-20" });

        const rule = yield* s.call("get_rule", { book, id: bill.ruleId });

        const added: RuleAction[] = [
          { op: "set", field: "notes", value: "", template: "{{payee}}" },
          { op: "set-split-amount", splitIndex: 1, method: "fixed-percent", value: 50 },
          { op: "set", field: "category", value: first, splitIndex: 1 },
          { op: "set-split-amount", splitIndex: 2, method: "remainder" },
          { op: "set", field: "category", value: second, splitIndex: 2 },
        ];

        yield* s.call("update_rule", {
          book,
          id: bill.ruleId,
          actions: [...rule.actions, ...added],
        });

        yield* s.call("update_schedule", {
          book,
          id: bill.id,
          name: "Food",
          category: null,
          notes: null,
        });

        const saved = yield* s.call("get_rule", { book, id: bill.ruleId });

        expect(saved.actions.filter((action) => action.op !== "link-schedule")).toEqual(added);
        expect(yield* row(bill.id)).toMatchObject({ categoryId: null, notes: null });
      }),
    );

    it.effect("sets its own category beside a split's", () =>
      Effect.gen(function* setsItsOwnCategoryBesideA() {
        const group = (yield* s.call("create_category_group", { book, name: "Living" })).id;
        const first = (yield* s.call("create_category", { book, name: "Food", groupId: group })).id;
        const second = (yield* s.call("create_category", { book, name: "Fun", groupId: group })).id;
        const bill = yield* schedule({ name: "Shop", amount: -1000, date: "2024-06-20" });

        const rule = yield* s.call("get_rule", { book, id: bill.ruleId });

        const split: RuleAction = { op: "set", field: "category", value: first, splitIndex: 1 };
        yield* s.call("update_rule", { book, id: bill.ruleId, actions: [...rule.actions, split] });

        yield* s.call("update_schedule", { book, id: bill.id, category: second });

        const saved = yield* s.call("get_rule", { book, id: bill.ruleId });

        expect(saved.actions).toContainEqual(split);
        expect(saved.actions).toContainEqual({ op: "set", field: "category", value: second });
        expect(present(yield* row(bill.id)).categoryId).toBe(second);
      }),
    );
  });

  describe("what is coming", () => {
    it.effect("lists occurrences through the window, with a missed date first", () =>
      Effect.gen(function* listsOccurrencesThroughTheWindowWith() {
        const monthly = yield* schedule({ amount: -100, date: "2024-06-20", frequency: "monthly" });
        expect(present(yield* row(monthly.id)).occurrences).toEqual([
          "2024-06-20",
          "2024-07-20",
          "2024-08-20",
        ]);
        const missed = yield* schedule({ name: "late", amount: -100, date: "2024-06-01" });
        expect(yield* row(missed.id)).toMatchObject({
          status: "missed",
          occurrences: ["2024-06-01"],
        });
        const short = yield* s.call("schedule_activity", { book, days: 15 });
        expect(short.until).toBe("2024-06-25");
        expect(
          present(short.schedules.find((each: { id: string }) => each.id === monthly.id))
            .occurrences,
        ).toEqual(["2024-06-20"]);
      }),
    );

    it.effect("drops a next date already paid", () =>
      Effect.gen(function* dropsANextDateAlreadyPaid() {
        const paid = yield* schedule({ amount: -100, date: "2024-06-12", frequency: "monthly" });
        yield* spend("2024-06-11", -100, "Other");
        link(paid.id, (yield* spend("2024-06-11", -100, "Other")).id);
        const found = yield* row(paid.id);
        expect(present(found).status).toBe("paid");
        expect(present(found).occurrences[0]).toBe("2024-07-12");
      }),
    );

    it.effect("totals the next twelve months from today, a yearly bill in its month", () =>
      Effect.gen(function* totalsTheNextTwelveMonthsFrom() {
        yield* schedule({ name: "a", amount: -100, date: "2024-06-05", frequency: "monthly" });
        yield* schedule({ name: "b", amount: 700, date: "2024-06-20", frequency: "monthly" });
        yield* schedule({ name: "c", amount: -1200, date: "2024-09-01", frequency: "yearly" });
        const { months } = yield* activity();
        expect(months).toHaveLength(12);
        expect(months[0]).toEqual({ month: "2024-06", out: 0, in: 700 });
        expect(months[1]).toEqual({ month: "2024-07", out: 100, in: 700 });
        expect(months[3]).toEqual({ month: "2024-09", out: 1300, in: 700 });
      }),
    );
  });

  describe("recent charges", () => {
    it.effect(
      "counts linked transactions, and matches unlinked ones by payee, account and day",
      () =>
        Effect.gen(function* countsLinkedTransactionsAndMatchesUnlinked() {
          yield* spend("2024-04-02", -1000);
          yield* spend("2024-05-15", -1000);
          yield* spend("2024-06-01", -1000);

          const rent = yield* schedule({
            payee: "Landlord",
            amount: -1000,
            date: "2024-03-01",
            frequency: "monthly",
          });

          link(rent.id, (yield* spend("2024-02-28", -1000, "Other")).id);
          const found = yield* row(rent.id);
          expect(
            present(found).charges.map((each: { date: string; linked: boolean }) => [
              each.date,
              each.linked,
            ]),
          ).toEqual([
            ["2024-02-28", true],
            ["2024-04-02", false],
            ["2024-06-01", false],
          ]);
          expect(present(found).linkedTransactions).toBe(1);
        }),
    );

    it.effect("links a transaction the schedule's rule matches when it is entered", () =>
      Effect.gen(function* linksATransactionTheScheduleS() {
        const rent = yield* schedule({
          payee: "Landlord",
          amount: -1000,
          date: "2024-03-01",
          frequency: "monthly",
        });

        yield* spend("2024-04-02", -1000);
        const found = yield* row(rent.id);
        expect(present(found).charges).toMatchObject([{ date: "2024-04-02", linked: true }]);
        expect(present(found).linkedTransactions).toBe(1);
      }),
    );

    it.effect("reads charges from before the schedule began", () =>
      Effect.gen(function* readsChargesFromBeforeTheSchedule() {
        const rent = yield* schedule({
          payee: "Landlord",
          amount: -1000,
          date: "2024-06-01",
          frequency: "monthly",
        });

        yield* spend("2024-01-01", -1000);
        yield* spend("2024-02-01", -1000);
        expect(present(yield* row(rent.id)).charges).toHaveLength(2);
      }),
    );

    it.effect("leaves out other accounts, money the other way and a very different amount", () =>
      Effect.gen(function* leavesOutOtherAccountsMoneyThe() {
        const savings = (yield* s.call("create_account", { book, name: "Savings" })).id;

        const rent = yield* schedule({
          payee: "Landlord",
          amount: -1000,
          date: "2024-03-01",
          frequency: "monthly",
        });

        yield* spend("2024-03-01", -1000, "Landlord", savings);
        yield* spend("2024-04-01", 1000);
        yield* spend("2024-05-01", -9000);
        expect(present(yield* row(rent.id)).charges).toEqual([]);
      }),
    );
  });

  describe("charged differently", () => {
    const netflix = (
      amountOp: NonNullable<ScheduleDraft["amountOp"]>,
      amount: number,
      extra: Partial<ScheduleDraft> = {},
    ) =>
      schedule({
        payee: "Netflix",
        amount,
        amountOp,
        date: "2024-01-15",
        frequency: "monthly",
        ...extra,
      });

    const charge = (date: string, amount: number) => spend(date, amount, "Netflix");

    it.effect("flags charges that settled away from an exact amount", () =>
      Effect.gen(function* flagsChargesThatSettledAwayFrom() {
        const { id } = yield* netflix("is", -1000);
        yield* charge("2024-03-15", -1000);
        yield* charge("2024-04-15", -1200);
        expect(present(yield* row(id)).drift).toBe(null);
        yield* charge("2024-05-15", -1200);
        expect(present(yield* row(id)).drift).toEqual({ actual: -1200, since: "2024-04-15" });
      }),
    );

    it.effect("leaves a one-off difference alone", () =>
      Effect.gen(function* leavesAOneOffDifferenceAlone() {
        const { id } = yield* netflix("is", -1000);
        yield* charge("2024-03-15", -1000);
        yield* charge("2024-04-15", -1200);
        yield* charge("2024-05-15", -1000);
        expect(present(yield* row(id)).drift).toBe(null);
      }),
    );

    it.effect("allows an about amount its 7.5% either side", () =>
      Effect.gen(function* allowsAnAboutAmountIts7() {
        const { id } = yield* netflix("isapprox", -1000);
        yield* charge("2024-04-15", -1050);
        yield* charge("2024-05-15", -1050);
        expect(present(yield* row(id)).drift).toBe(null);
        yield* charge("2024-02-15", -1300);
        yield* charge("2024-03-15", -1300);
        const other = (yield* netflix("isapprox", -1000, { name: "other", payee: "Disney" })).id;
        yield* spend("2024-04-15", -1300, "Disney");
        yield* spend("2024-05-15", -1300, "Disney");
        expect(present(yield* row(other)).drift).toMatchObject({ actual: -1300 });
      }),
    );

    it.effect("flags a varying amount only after three charges on one side of its range", () =>
      Effect.gen(function* flagsAVaryingAmountOnlyAfter() {
        const { id } = yield* netflix("isbetween", -1000, { amountTo: -1200, payee: "Energy" });
        yield* spend("2024-03-15", -1400, "Energy");
        yield* spend("2024-04-15", -1450, "Energy");
        expect(present(yield* row(id)).drift).toBe(null);
        yield* spend("2024-05-15", -1500, "Energy");
        expect(present(yield* row(id)).drift).toEqual({ actual: -1450, since: "2024-03-15" });
      }),
    );
  });

  describe("gone quiet", () => {
    it.effect("counts dates since the last charge, once two have passed", () =>
      Effect.gen(function* countsDatesSinceTheLastCharge() {
        const gym = yield* schedule({
          payee: "Gym",
          amount: -500,
          date: "2024-01-05",
          frequency: "monthly",
        });

        yield* spend("2024-03-05", -500, "Gym");
        expect(present(yield* row(gym.id)).quiet).toEqual({ dates: 3, lastCharge: "2024-03-05" });
        yield* spend("2024-05-05", -500, "Gym");
        expect(present(yield* row(gym.id)).quiet).toBe(null);
      }),
    );

    it.effect("only counts dates from when it began, and never a one-off", () =>
      Effect.gen(function* onlyCountsDatesFromWhenIt() {
        const fresh = yield* schedule({
          payee: "Gym",
          amount: -500,
          date: "2024-06-05",
          frequency: "monthly",
        });

        expect(present(yield* row(fresh.id)).quiet).toBe(null);
        const once = yield* schedule({ name: "once", amount: -500, date: "2024-01-05" });
        expect(present(yield* row(once.id)).quiet).toBe(null);
      }),
    );
  });

  describe("how it ends", () => {
    it.effect("gives the last day of a recurrence with an end", () =>
      Effect.gen(function* givesTheLastDayOfA() {
        const times = yield* schedule({
          amount: -500,
          date: "2024-06-05",
          frequency: "monthly",
          endMode: "after_n_occurrences",
          endOccurrences: 3,
        });

        expect(present(yield* row(times.id)).endsOn).toBe("2024-08-05");

        const open = yield* schedule({
          name: "open",
          amount: -500,
          date: "2024-06-05",
          frequency: "monthly",
        });

        expect(present(yield* row(open.id)).endsOn).toBe(null);
      }),
    );
  });

  describe("deleting", () => {
    it.effect("removes the schedule and its rule and keeps linked transactions", () =>
      Effect.gen(function* removesTheScheduleAndItsRule() {
        const rent = yield* schedule({ amount: -1000, date: "2024-06-20", frequency: "monthly" });
        const tx = yield* spend("2024-06-01", -1000, "Other");
        link(rent.id, tx.id);
        yield* s.call("delete_schedule", { book, id: rent.id });
        expect((yield* activity()).schedules).toEqual([]);
        expect((yield* s.call("list_rules", { book })).map((each) => each.id)).not.toContain(
          rent.ruleId,
        );
        expect((yield* s.call("get_transaction", { book, id: tx.id })).id).toBe(tx.id);
      }),
    );

    it.effect("comes back with undo, rule and all", () =>
      Effect.gen(function* comesBackWithUndoRuleAnd() {
        const rent = yield* schedule({ amount: -1000, date: "2024-06-20", frequency: "monthly" });
        yield* s.call("delete_schedule", { book, id: rent.id });
        yield* s.call("undo", { book });
        expect(present(yield* row(rent.id)).ruleId).toBe(rent.ruleId);
        expect((yield* s.call("list_rules", { book })).map((each) => each.id)).toContain(
          rent.ruleId,
        );
      }),
    );
  });
});
