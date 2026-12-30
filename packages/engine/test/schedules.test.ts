import { Effect } from "effect";
import { DatabaseSync } from "node:sqlite";
import { vi } from "vitest";
import { afterEach, beforeEach, describe, expect, it } from "@effect/vitest";
import { localNoon, scratch, present } from "./helpers.ts";
import type { BookInput, Scratch } from "./helpers.ts";
import { areConditionValuesEqual, updateConditions } from "../src/schedules/status.ts";
import type { Condition } from "../src/schedules/status.ts";

const setToday = (day: string) => vi.setSystemTime(localNoon(day));

describe("Actual's `server/schedules/app.test.ts`, through the schedule operations. Actual's tests run on 2017-01-01; the clock is set to that day unless a test moves it.", () => {
  let s: Scratch;

  let book: string;

  let checking: string;

  const sql = (statement: string, ...params: (string | number | null)[]) => {
    const db = new DatabaseSync(s.path.join(s.home, "books", `${book}.sqlite`));

    try {
      db.prepare(statement).run(...params);
    } finally {
      db.close();
    }
  };

  const setNextDate = (id: string, day: string) => {
    sql("UPDATE schedules SET next_date = ? WHERE id = ?", Number(day.replaceAll("-", "")), id);
  };

  const linkedTransaction = Effect.fnUntraced(function* linkedTransaction(
    schedule: string,
    date: string,
    amount: number,
  ) {
    const tx = yield* s.call("create_transaction", { book, date, account: checking, amount });
    sql("UPDATE transactions SET schedule_id = ? WHERE id = ?", schedule, tx.id);

    return tx;
  });

  const scheduleTransactions = Effect.fnUntraced(function* scheduleTransactions(schedule: string) {
    return (yield* s.call("list_transactions", { book, account: checking })).rows
      .filter((row) => row.scheduleId === schedule)
      .map((row) => ({ date: row.date, amount: row.amount }))
      .toSorted((a, b) => a.date.localeCompare(b.date));
  });

  const twiceAMonth = {
    date: "2020-12-20",
    frequency: "monthly",
    patterns: [
      { type: "day", value: 15 },
      { type: "day", value: 30 },
    ],
  } as const;

  beforeEach(() =>
    Effect.gen(function* setUp() {
      vi.useFakeTimers({ toFake: ["Date"] });
      setToday("2017-01-01");
      s = yield* scratch;
      book = (yield* s.call("create_book", { name: "Test" })).id;
      checking = (yield* s.call("create_account", { book, name: "Checking" })).id;
    }),
  );

  afterEach(() => {
    vi.useRealTimers();
  });

  describe("schedule conditions", () => {
    it("updates conditions when they exist", () => {
      const updated = updateConditions(
        [
          { op: "is", field: "payee", value: "FOO" },
          { op: "is", field: "date", value: "2020-01-01" },
        ],
        [{ op: "is", field: "payee", value: "bar" }],
      );

      expect(
        updated,
        "A transaction linked to a schedule, as Actual's tests insert one.",
      ).toHaveLength(2);
      expect(present(updated[0]).value).toBe("bar");
    });

    it("adds conditions that don't exist", () => {
      const conds: Condition[] = [
        { op: "contains", field: "payee", value: "FOO" },
        { op: "contains", field: "notes", value: "dflksjdflskdjf" },
      ];

      expect(updateConditions(conds, [{ op: "is", field: "payee", value: "bar" }])).toHaveLength(3);
    });

    it("compares condition values deeply regardless of key order", () => {
      expect(
        areConditionValuesEqual(
          {
            value: {
              start: "2020-12-20",
              frequency: "monthly",
              patterns: [{ type: "day", value: 15 }],
            },
            field: "date",
          },
          {
            field: "date",
            value: {
              patterns: [{ value: 15, type: "day" }],
              frequency: "monthly",
              start: "2020-12-20",
            },
          },
        ),
      ).toBe(true);
      expect(
        areConditionValuesEqual(
          [{ field: "date" }, { field: "account" }],
          [{ field: "account" }, { field: "date" }],
        ),
      ).toBe(false);
      expect(
        [
          [null, undefined],
          [undefined, undefined],
        ].map(([left, right]) => areConditionValuesEqual(left, right)),
      ).toEqual([false, true]);
    });
  });

  describe("schedules", () => {
    it.effect("creates a schedule stored as a rule that links its transactions", () =>
      Effect.gen(function* createsAScheduleStoredAsA() {
        const schedule = yield* s.call("create_schedule", {
          book,
          name: "Paycheck",
          payee: "Employer",
          account: checking,
          amount: 250_000,
          ...twiceAMonth,
        });

        expect(schedule.nextDate).toBe("2020-12-30");
        expect(schedule.ruleId).toBeTruthy();
        expect(schedule.payee).toBe("Employer");
        expect(schedule.amount).toEqual({ op: "isapprox", value: 250_000 });
        expect(schedule.description).toBe("Every month on the 15th and 30th");
        expect(schedule.status).toBe("scheduled");
        const rules = yield* s.call("list_rules", { book });
        const rule = rules.find((each) => each.id === schedule.ruleId);
        expect(present(rule).actions).toEqual([{ op: "link-schedule", value: schedule.id }]);
        expect(present(rule).conditions.map((cond) => [cond.field, cond.op])).toEqual([
          ["payee", "is"],
          ["account", "is"],
          ["amount", "isapprox"],
          ["date", "isapprox"],
        ]);
        expect((yield* s.fails("create_schedule", { book, amount: 1 }))._tag).toBeDefined();
      }),
    );

    it.effect("trims schedule names when creating and updating schedules", () =>
      Effect.gen(function* trimsScheduleNamesWhenCreatingAnd() {
        const created = yield* s.call("create_schedule", {
          book,
          name: "  Rent  ",
          amount: -1,
          date: "2020-12-20",
        });

        expect(created.name).toBe("Rent");

        const updated = yield* s.call("update_schedule", {
          book,
          id: created.id,
          name: "  Mortgage  ",
        });

        expect(updated.name).toBe("Mortgage");
      }),
    );

    it.effect("treats names as duplicates after trimming whitespace", () =>
      Effect.gen(function* treatsNamesAsDuplicatesAfterTrimming() {
        yield* s.call("create_schedule", { book, name: "Rent", amount: -1, date: "2020-12-20" });

        const error = yield* s.fails("create_schedule", {
          book,
          name: "  Rent  ",
          amount: -1,
          date: "2020-12-20",
        });

        expect(error.message).toMatch(/same name/u);
      }),
    );

    it.effect("updates a schedule, and its next date when the date changes", () =>
      Effect.gen(function* updatesAScheduleAndItsNext() {
        const created = yield* s.call("create_schedule", {
          book,
          payee: "foo",
          amount: -1,
          ...twiceAMonth,
        });

        expect(created.nextDate).toBe("2020-12-30");
        expect(created.postsTransaction).toBe(false);
        setToday("2021-05-17");

        const updated = yield* s.call("update_schedule", {
          book,
          id: created.id,
          postsTransaction: true,
          patterns: [
            { type: "day", value: 18 },
            { type: "day", value: 29 },
          ],
        });

        expect(updated.nextDate).toBe("2021-05-18");
        expect(updated.postsTransaction).toBe(true);
      }),
    );

    it.effect("does not update the next date when unrelated conditions change", () =>
      Effect.gen(function* doesNotUpdateTheNextDate() {
        const created = yield* s.call("create_schedule", {
          book,
          payee: "foo",
          amount: -1,
          ...twiceAMonth,
        });

        setToday("2021-05-17");
        const updated = yield* s.call("update_schedule", { book, id: created.id, payee: "bar" });
        expect(updated.nextDate).toBe("2020-12-30");
        expect(updated.payee).toBe("bar");
      }),
    );

    it.effect("does not update the next date when the date is given unchanged", () =>
      Effect.gen(function* doesNotUpdateTheNextDate() {
        const created = yield* s.call("create_schedule", { book, amount: -1, ...twiceAMonth });
        setToday("2021-05-17");
        const updated = yield* s.call("update_schedule", { book, id: created.id, ...twiceAMonth });
        expect(updated.nextDate).toBe("2020-12-30");
      }),
    );

    it.effect("preserves skipped dates on rename but resets them when the account changes", () =>
      Effect.gen(function* preservesSkippedDatesOnRenameBut() {
        setToday("2021-05-17");
        const savings = (yield* s.call("create_account", { book, name: "Savings" })).id;

        const created = yield* s.call("create_schedule", {
          book,
          account: checking,
          amount: -1,
          date: "2021-05-17",
          frequency: "monthly",
          patterns: [{ type: "day", value: 17 }],
        });

        yield* s.call("skip_schedule_date", { book, id: created.id });

        const renamed = yield* s.call("update_schedule", {
          book,
          id: created.id,
          name: "Broadband",
          account: checking,
        });

        expect(renamed.nextDate).toBe("2021-06-17");
        const moved = yield* s.call("update_schedule", { book, id: created.id, account: savings });
        expect(moved.nextDate).toBe("2021-05-17");
      }),
    );

    it.effect("deletes a schedule and its rule", () =>
      Effect.gen(function* deletesAScheduleAndItsRule() {
        const created = yield* s.call("create_schedule", { book, amount: -1, ...twiceAMonth });
        expect(yield* s.call("list_schedules", { book })).toHaveLength(1);
        yield* s.call("delete_schedule", { book, id: created.id });
        expect(yield* s.call("list_schedules", { book })).toHaveLength(0);
        const rules = yield* s.call("list_rules", { book });
        expect(rules.some((rule) => rule.id === created.ruleId)).toBe(false);
      }),
    );

    it.effect("computes the next date again from today when asked", () =>
      Effect.gen(function* computesTheNextDateAgainFrom() {
        const created = yield* s.call("create_schedule", { book, amount: -1, ...twiceAMonth });
        setToday("2021-05-17");

        const reset = yield* s.call("update_schedule", {
          book,
          id: created.id,
          resetNextDate: true,
        });

        expect(reset.nextDate).toBe("2021-05-30");
      }),
    );

    it.effect.each([
      [{}, "2020-12-05", "2020-12-12"],
      [{ skipWeekend: true, weekendSolveMode: "after" }, "2020-12-07", "2020-12-14"],
      [{ skipWeekend: true, weekendSolveMode: "before" }, "2020-12-04", "2020-12-11"],
    ] as const)("skips the next date (%o)", ([weekend, first, skipped]) =>
      Effect.gen(function* skipsTheNextDate() {
        const created = yield* s.call("create_schedule", {
          book,
          amount: -1,
          date: "2020-12-05",
          frequency: "weekly",
          ...weekend,
        });

        expect(created.nextDate, "December 2020: Saturdays are the 5th, 12th, 19th and 26th.").toBe(
          first,
        );
        expect((yield* s.call("skip_schedule_date", { book, id: created.id })).nextDate).toBe(
          skipped,
        );
      }),
    );

    it.effect("skips to the Monday after a `before` weekend adjustment", () =>
      Effect.gen(function* skipsToTheMondayAfterA() {
        const created = yield* s.call("create_schedule", {
          book,
          amount: -1,
          date: "2020-12-04",
          frequency: "daily",
          skipWeekend: true,
          weekendSolveMode: "before",
        });

        expect(created.nextDate).toBe("2020-12-04");
        expect((yield* s.call("skip_schedule_date", { book, id: created.id })).nextDate).toBe(
          "2020-12-07",
        );
      }),
    );

    it.effect("keeps an occurrence moved `after` the weekend onto a later day when created", () =>
      Effect.gen(function* keepsAnOccurrenceMovedAfterThe() {
        for (const frequency of ["weekly", "monthly"] as const) {
          const created = yield* s.call("create_schedule", {
            book,
            name: frequency,
            amount: -1,
            date: "2016-12-31",
            frequency,
            skipWeekend: true,
            weekendSolveMode: "after",
          });

          expect(
            created.nextDate,
            "Saturday 31 December moves to Monday 2 January, still ahead of Sunday 1 January.",
          ).toBe("2017-01-02");
        }
      }),
    );

    it.effect("keeps an occurrence moved `after` the weekend onto a later day when updated", () =>
      Effect.gen(function* keepsAnOccurrenceMovedAfterThe() {
        const created = yield* s.call("create_schedule", { book, amount: -1, date: "2020-12-20" });
        setToday("2021-05-23");

        const updated = yield* s.call("update_schedule", {
          book,
          id: created.id,
          date: "2021-05-22",
          frequency: "weekly",
          skipWeekend: true,
          weekendSolveMode: "after",
        });

        expect(updated.nextDate, "Sunday 23 May: Saturday 22 May moves to Monday 24 May.").toBe(
          "2021-05-24",
        );
      }),
    );

    it.effect("keeps the last date of a schedule that has ended", () =>
      Effect.gen(function* keepsTheLastDateOfA() {
        const created = yield* s.call("create_schedule", {
          book,
          amount: -1,
          date: "2016-11-07",
          frequency: "weekly",
          endMode: "after_n_occurrences",
          endOccurrences: 2,
        });

        expect(created.nextDate).toBe("2016-11-14");
      }),
    );

    it.effect("completes and restores a schedule", () =>
      Effect.gen(function* completesAndRestoresASchedule() {
        const created = yield* s.call("create_schedule", {
          book,
          amount: -1,
          date: "2016-12-05",
          frequency: "weekly",
        });

        expect(created.nextDate).toBe("2017-01-02");
        const completed = yield* s.call("complete_schedule", { book, id: created.id });
        expect(completed.status).toBe("completed");
        setToday("2017-02-01");
        const restored = yield* s.call("restore_schedule", { book, id: created.id });
        expect(restored.completed).toBe(false);
        expect(restored.nextDate).toBe("2017-02-06");
        expect(yield* s.call("list_schedules", { book, completed: true })).toHaveLength(0);
      }),
    );

    it.effect(
      "makes a schedule one-off with frequency null and keeps category and notes as actions",
      () =>
        Effect.gen(function* makesAScheduleOneOffWith() {
          const groups = yield* s.call("list_categories", { book });
          const food = present(present(groups[0]).categories[0]).id;

          const created = yield* s.call("create_schedule", {
            book,
            amount: -1,
            date: "2017-02-01",
            frequency: "monthly",
            category: food,
            notes: "groceries",
          });

          expect(created.categoryId).toBe(food);
          expect(created.notes).toBe("groceries");

          const updated = yield* s.call("update_schedule", {
            book,
            id: created.id,
            frequency: null,
            notes: null,
          });

          expect(updated.date).toBe("2017-02-01");
          expect(updated.notes).toBeNull();
          expect(updated.categoryId).toBe(food);
        }),
    );
  });

  describe("statuses and matching", () => {
    it.effect("counts a transaction linked to the schedule as paid for its next date", () =>
      Effect.gen(function* countsATransactionLinkedToThe() {
        const created = yield* s.call("create_schedule", {
          book,
          account: checking,
          amount: -1000,
          date: "2017-01-03",
        });

        expect(created.status).toBe("upcoming");
        yield* linkedTransaction(created.id, "2017-01-03", -1000);
        expect((yield* s.call("get_schedule", { book, id: created.id })).status).toBe("paid");
      }),
    );

    it.effect("counts an early payment within two days for an approximate recurring date", () =>
      Effect.gen(function* countsAnEarlyPaymentWithinTwo() {
        const created = yield* s.call("create_schedule", {
          book,
          account: checking,
          amount: -1000,
          date: "2017-01-03",
          frequency: "monthly",
        });

        yield* linkedTransaction(created.id, "2017-01-01", -1000);
        expect((yield* s.call("get_schedule", { book, id: created.id })).status).toBe("paid");
      }),
    );

    it.effect("gives due, missed, upcoming and scheduled as of today", () =>
      Effect.gen(function* givesDueMissedUpcomingAndScheduled() {
        const status = Effect.fnUntraced(function* status(date: string) {
          return (yield* s.call("create_schedule", { book, amount: -1, date })).id;
        });

        const due = yield* status("2017-01-01");
        const missed = yield* status("2016-12-20");
        const upcoming = yield* status("2017-01-05");
        const later = yield* status("2017-02-05");

        const byId = new Map(
          (yield* s.call("list_schedules", { book })).map((each) => [each.id, each.status]),
        );

        expect([byId.get(due), byId.get(missed), byId.get(upcoming), byId.get(later)]).toEqual([
          "due",
          "missed",
          "upcoming",
          "scheduled",
        ]);

        const month = new Map(
          (yield* s.call("list_schedules", { book, upcomingLength: "5-week" })).map((each) => [
            each.id,
            each.status,
          ]),
        );

        expect(month.get(later)).toBe("upcoming");
      }),
    );

    it.effect("links a matching transaction through the schedule's rule", () =>
      Effect.gen(function* linksAMatchingTransactionThroughThe() {
        const created = yield* s.call("create_schedule", {
          book,
          payee: "Landlord",
          account: checking,
          amount: -120_000,
          amountOp: "is",
          date: "2017-01-03",
          frequency: "monthly",
        });

        const tx = yield* s.call("create_transaction", {
          book,
          date: "2017-01-02",
          account: checking,
          amount: -120_000,
          payee: "Landlord",
        });

        expect(tx.scheduleId).toBe(created.id);
        expect((yield* s.call("get_schedule", { book, id: created.id })).status).toBe("paid");
      }),
    );
  });

  describe("posting", () => {
    it.effect("posts a schedule's transaction on its next date and moves a recurring one on", () =>
      Effect.gen(function* postsAScheduleSTransactionOn() {
        const groups = yield* s.call("list_categories", { book });
        const food = present(present(groups[0]).categories[0]).id;

        const created = yield* s.call("create_schedule", {
          book,
          payee: "Grocer",
          account: checking,
          amount: -5000,
          amountOp: "isbetween",
          amountTo: -7000,
          date: "2017-01-03",
          frequency: "weekly",
          category: food,
          notes: "weekly shop",
        });

        const tx = yield* s.call("post_schedule_transaction", { book, id: created.id });
        expect(tx.scheduleId).toBe(created.id);
        expect(tx.date).toBe("2017-01-03");
        expect(tx.payee).toBe("Grocer");
        expect(tx.notes).toBe("weekly shop");
        expect(tx.postings.map((p) => [p.accountId, p.amount])).toEqual([
          [checking, -6000],
          [food, 6000],
        ]);
        expect((yield* s.call("get_schedule", { book, id: created.id })).nextDate).toBe(
          "2017-01-10",
        );
      }),
    );

    it.effect("posts today when asked", () =>
      Effect.gen(function* postsTodayWhenAsked() {
        const created = yield* s.call("create_schedule", {
          book,
          account: checking,
          amount: -100,
          date: "2016-12-20",
        });

        const tx = yield* s.call("post_schedule_transaction", {
          book,
          id: created.id,
          today: true,
        });

        expect(tx.date).toBe("2017-01-01");
        expect((yield* s.call("get_schedule", { book, id: created.id })).status).toBe("paid");
      }),
    );

    it.effect("refuses to post a schedule without an account", () =>
      Effect.gen(function* refusesToPostAScheduleWithout() {
        const created = yield* s.call("create_schedule", {
          book,
          amount: -100,
          date: "2017-01-01",
        });

        const error = yield* s.fails("post_schedule_transaction", { book, id: created.id });
        expect(error._tag).toBe("InvalidRequest");
      }),
    );
  });

  const autoPost = (
    recurrence: Pick<BookInput<"create_schedule">, "date"> & Partial<BookInput<"create_schedule">>,
  ) =>
    s.call("create_schedule", {
      book,
      postsTransaction: true,
      account: checking,
      amount: -10_000,
      amountOp: "is",
      dateOp: "is",
      ...recurrence,
    });

  describe("the schedule service", () => {
    it.effect("auto-posts every missed recurring occurrence while catching up", () =>
      Effect.gen(function* autoPostsEveryMissedRecurringOccurrence() {
        const created = yield* autoPost({ date: "2016-12-05", frequency: "weekly", interval: 2 });
        setNextDate(created.id, "2016-12-05");
        const result = yield* s.call("run_schedules", { book });
        expect(result.posted).toHaveLength(2);
        expect(yield* scheduleTransactions(created.id)).toEqual([
          { date: "2016-12-05", amount: -10_000 },
          { date: "2016-12-19", amount: -10_000 },
        ]);
        expect((yield* s.call("get_schedule", { book, id: created.id })).nextDate).toBe(
          "2017-01-02",
        );
      }),
    );

    it.effect("continues auto-post catch-up after an already paid occurrence", () =>
      Effect.gen(function* continuesAutoPostCatchUpAfter() {
        const created = yield* autoPost({ date: "2016-12-05", frequency: "weekly", interval: 2 });
        setNextDate(created.id, "2016-12-05");
        yield* linkedTransaction(created.id, "2016-12-05", -10_000);
        yield* s.call("run_schedules", { book });
        expect(yield* scheduleTransactions(created.id)).toEqual([
          { date: "2016-12-05", amount: -10_000 },
          { date: "2016-12-19", amount: -10_000 },
        ]);
        expect((yield* s.call("get_schedule", { book, id: created.id })).nextDate).toBe(
          "2017-01-02",
        );
      }),
    );

    it.effect("catches up an auto-post schedule moved `before` a weekend occurrence", () =>
      Effect.gen(function* catchesUpAnAutoPostSchedule() {
        const created = yield* autoPost({
          date: "2016-12-24",
          frequency: "weekly",
          skipWeekend: true,
          weekendSolveMode: "before",
        });

        setNextDate(created.id, "2016-12-23");
        yield* linkedTransaction(created.id, "2016-12-23", -10_000);
        yield* s.call("run_schedules", { book });
        expect(yield* scheduleTransactions(created.id)).toEqual([
          { date: "2016-12-23", amount: -10_000 },
          { date: "2016-12-30", amount: -10_000 },
        ]);
        expect((yield* s.call("get_schedule", { book, id: created.id })).nextDate).toBe(
          "2017-01-06",
        );
      }),
    );

    it.effect("completes one-time auto-post schedules that are already paid", () =>
      Effect.gen(function* completesOneTimeAutoPostSchedules() {
        const created = yield* autoPost({ date: "2016-12-05" });
        yield* linkedTransaction(created.id, "2016-12-05", -10_000);
        const result = yield* s.call("run_schedules", { book });
        expect(result.completed).toEqual([created.id]);
        expect((yield* s.call("get_schedule", { book, id: created.id })).completed).toBe(true);
        expect(yield* scheduleTransactions(created.id)).toHaveLength(1);
      }),
    );

    it.effect("auto-posts one-time schedules that are due", () =>
      Effect.gen(function* autoPostsOneTimeSchedulesThat() {
        const created = yield* autoPost({ date: "2016-12-31" });
        yield* s.call("run_schedules", { book });
        expect(yield* scheduleTransactions(created.id)).toEqual([
          { date: "2016-12-31", amount: -10_000 },
        ]);
      }),
    );

    it.effect("keeps a schedule posted today paid for the rest of the day", () =>
      Effect.gen(function* keepsASchedulePostedTodayPaid() {
        const created = yield* autoPost({ date: "2016-12-18", frequency: "weekly" });
        setNextDate(created.id, "2017-01-01");
        yield* s.call("run_schedules", { book });
        expect(yield* scheduleTransactions(created.id)).toEqual([
          { date: "2017-01-01", amount: -10_000 },
        ]);
        expect((yield* s.call("get_schedule", { book, id: created.id })).nextDate).toBe(
          "2017-01-01",
        );
        yield* s.call("run_schedules", { book });
        expect(yield* scheduleTransactions(created.id)).toHaveLength(1);
        const after = yield* s.call("get_schedule", { book, id: created.id });
        expect([after.nextDate, after.status]).toEqual(["2017-01-01", "paid"]);
      }),
    );

    it.effect("keeps a `set amount` action in sync when the amount is edited", () =>
      Effect.gen(function* keepsASetAmountActionIn() {
        const created = yield* autoPost({ date: "2016-12-31", amount: -6000 });

        const rule = (yield* s.call("list_rules", { book })).find(
          (each) => each.id === created.ruleId,
        );

        sql(
          "UPDATE rules SET actions = ? WHERE id = ?",
          JSON.stringify([{ op: "set", field: "amount", value: -6000 }, ...present(rule).actions]),
          created.ruleId,
        );
        yield* s.call("update_schedule", { book, id: created.id, amount: -8000 });
        yield* s.call("run_schedules", { book });
        expect((yield* scheduleTransactions(created.id)).map((tx) => tx.amount)).toEqual([-8000]);
      }),
    );

    it.effect("moves a paid recurring schedule that does not post to its next date", () =>
      Effect.gen(function* movesAPaidRecurringScheduleThat() {
        const created = yield* s.call("create_schedule", {
          book,
          account: checking,
          amount: -100,
          date: "2016-12-20",
          frequency: "weekly",
        });

        setNextDate(created.id, "2016-12-27");
        yield* linkedTransaction(created.id, "2016-12-27", -100);
        const result = yield* s.call("run_schedules", { book });
        expect(result.advanced).toEqual([created.id]);
        expect((yield* s.call("get_schedule", { book, id: created.id })).nextDate).toBe(
          "2017-01-03",
        );
      }),
    );

    it.effect("leaves schedules on closed accounts alone", () =>
      Effect.gen(function* leavesSchedulesOnClosedAccountsAlone() {
        yield* s.call("create_transaction", {
          book,
          date: "2016-12-01",
          account: checking,
          amount: 0,
        });
        yield* autoPost({ date: "2016-12-31" });
        yield* s.call("close_account", { book, id: checking });
        expect((yield* s.call("run_schedules", { book })).posted).toEqual([]);
      }),
    );
  });

  describe("dates and previews", () => {
    it.effect("lists the coming days of a schedule", () =>
      Effect.gen(function* listsTheComingDaysOfA() {
        const created = yield* s.call("create_schedule", {
          book,
          amount: -1,
          date: "2017-01-15",
          frequency: "monthly",
        });

        expect(yield* s.call("list_schedule_dates", { book, id: created.id, count: 3 })).toEqual([
          "2017-01-15",
          "2017-02-15",
          "2017-03-15",
        ]);
        expect(
          yield* s.call("list_schedule_dates", {
            book,
            id: created.id,
            from: "2017-03-01",
            to: "2017-04-30",
          }),
        ).toEqual(["2017-03-15", "2017-04-15"]);
      }),
    );

    it.effect(
      "previews a recurrence as the editor does, skipping months without the day as Actual",
      () =>
        Effect.gen(function* previewsARecurrenceAsTheEditor() {
          expect(
            yield* s.call("preview_recurrence", {
              book,
              start: "2016-12-31",
              frequency: "monthly",
              interval: 1,
              skipWeekend: true,
              weekendSolveMode: "after",
              count: 3,
            }),
          ).toEqual({
            description: "Every month on the 31st (after weekend)",
            dates: ["2017-01-31", "2017-03-31", "2017-05-31"],
          });
        }),
    );

    it.effect("previews the schedules' coming transactions for a register", () =>
      Effect.gen(function* previewsTheSchedulesComingTransactionsFor() {
        const savings = (yield* s.call("create_account", { book, name: "Savings" })).id;

        const weekly = yield* s.call("create_schedule", {
          book,
          payee: "Cafe",
          account: checking,
          amount: -500,
          date: "2016-12-26",
          frequency: "weekly",
        });

        yield* s.call("create_schedule", {
          book,
          account: savings,
          amount: 100,
          date: "2017-01-02",
        });
        yield* s.call("create_schedule", {
          book,
          account: checking,
          amount: -1,
          date: "2017-03-01",
        });

        const rows = yield* s.call("list_scheduled_transactions", {
          book,
          account: checking,
          upcomingLength: "14",
        });

        expect(rows.map((row) => [row.date, row.forceUpcoming])).toEqual([
          ["2017-01-09", true],
          ["2017-01-02", false],
        ]);
        expect(rows[0]).toMatchObject({
          id: `preview/${weekly.id}/2017-01-09`,
          scheduleId: weekly.id,
          payee: "Cafe",
          amount: -500,
          status: "upcoming",
        });
        expect(
          (yield* s.call("list_scheduled_transactions", { book })).map((row) => row.date),
        ).toEqual(["2017-01-02", "2017-01-02"]);
      }),
    );
  });

  describe("finding schedules", () => {
    it.effect("finds a monthly payment and a weekly one in the history", () =>
      Effect.gen(function* findsAMonthlyPaymentAndA() {
        setToday("2017-06-20");

        const add = (date: string, amount: number, payee: string) =>
          s.call("create_transaction", { book, date, account: checking, amount, payee });

        for (const date of [
          "2017-01-05",
          "2017-02-06",
          "2017-03-05",
          "2017-04-05",
          "2017-05-04",
          "2017-06-05",
        ]) {
          yield* add(date, -89_900, "Gym");
        }

        for (const date of [
          "2017-05-02",
          "2017-05-09",
          "2017-05-16",
          "2017-05-23",
          "2017-05-30",
          "2017-06-06",
        ]) {
          yield* add(date, date === "2017-05-16" ? -1250 : -1200, "Bakery");
        }

        yield* add("2017-06-01", -5000, "One-off");
        const found = yield* s.call("find_schedules", { book });
        const byPayee = new Map(found.map((each) => [each.payee, each]));
        expect(
          [...byPayee.keys()].toSorted((a, b) => present(a).localeCompare(present(b))),
        ).toEqual(["Bakery", "Gym"]);
        expect(byPayee.get("Gym")).toMatchObject({
          accountId: checking,
          amount: -89_900,
          amountOp: "is",
          dateOp: "isapprox",
          date: { frequency: "monthly", start: "2017-01-05", interval: 1 },
        });
        expect(byPayee.get("Bakery")).toMatchObject({
          amountOp: "isapprox",
          dateOp: "is",
          date: { frequency: "weekly", start: "2017-05-02" },
          description: "Every week on Tuesday",
        });
      }),
    );
  });
});
