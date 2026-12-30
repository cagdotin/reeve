import { Effect } from "effect";
import { DatabaseSync } from "node:sqlite";
import { vi } from "vitest";
import { afterEach, beforeEach, describe, expect, it } from "@effect/vitest";
import { localNoon, scratch, present } from "./helpers.ts";
import type { BookInput, Output, Overrides, Scratch } from "./helpers.ts";

describe("Actual's `server/forecast/app.test.ts`, through `forecast_balances`, on 2024-03-10.", () => {
  let s: Scratch;

  let book: string;

  let checking: string;

  const link = (schedule: string, transaction: string) => {
    const db = new DatabaseSync(s.path.join(s.home, "books", `${book}.sqlite`));

    try {
      db.prepare("UPDATE transactions SET schedule_id = ? WHERE id = ?").run(schedule, transaction);
    } finally {
      db.close();
    }
  };

  const add = (date: string, amount: number, account = checking) =>
    s.call("create_transaction", { book, date, account, amount });

  const schedule = (input: Overrides<"create_schedule", "account" | "amountOp" | "dateOp">) =>
    s.call("create_schedule", { book, account: checking, amountOp: "is", dateOp: "is", ...input });

  const forecast = (input: Partial<BookInput<"forecast_balances">>) =>
    s.call("forecast_balances", { book, ...input });

  const byDate = (result: Output<"forecast_balances">, account = checking) =>
    Object.fromEntries(
      result.dataPoints
        .filter((point) => point.accountId === account)
        .map((point) => [point.date, point]),
    );

  beforeEach(() =>
    Effect.gen(function* setUp() {
      vi.useFakeTimers({ toFake: ["Date"] });
      vi.setSystemTime(localNoon("2024-03-10"));
      s = yield* scratch;
      book = (yield* s.call("create_book", { name: "Test" })).id;
      checking = (yield* s.call("create_account", { book, name: "Checking" })).id;
    }),
  );

  afterEach(() => {
    vi.useRealTimers();
  });

  describe("balance forecast", () => {
    it.effect("reconciles projected and recorded occurrences without double counting", () =>
      Effect.gen(function* reconcilesProjectedAndRecordedOccurrencesWithout() {
        const salary = yield* schedule({
          amount: 500_000,
          date: "2024-03-10",
          frequency: "monthly",
        });

        yield* add("2024-02-01", 100_000);
        link(salary.id, (yield* add("2024-03-10", 500_000)).id);

        const result = yield* forecast({
          accounts: [checking],
          from: "2024-03-01",
          to: "2024-04-30",
        });

        const points = byDate(result);
        expect(present(points["2024-03-09"]).balance).toBe(100_000);
        expect(points["2024-03-10"]).toMatchObject({
          balance: 600_000,
          recordedAmount: 500_000,
          transactions: [],
        });
        expect(points["2024-04-10"]).toMatchObject({
          balance: 1_100_000,
          transactions: [{ amount: 500_000, scheduleId: salary.id, isTransfer: false }],
        });
        expect(present(points["2024-04-30"]).balance).toBe(1_100_000);
      }),
    );

    it.effect("shows the real running balance for historical months", () =>
      Effect.gen(function* showsTheRealRunningBalanceFor() {
        yield* add("2024-01-05", 1000);
        yield* add("2024-03-20", -200);

        const result = yield* forecast({
          accounts: [checking],
          from: "2024-01-01",
          to: "2024-04-30",
        });

        const points = byDate(result);
        expect(present(points["2024-01-01"]).balance).toBe(0);
        expect(present(points["2024-01-05"]).balance).toBe(1000);
        expect(present(points["2024-03-19"]).balance).toBe(1000);
        expect(present(points["2024-03-20"]).balance).toBe(800);
        expect(present(points["2024-04-30"]).balance).toBe(800);
        expect(result.dataPoints).toHaveLength(121);
        expect(result.lowestBalance).toEqual({
          date: "2024-01-01",
          balance: 0,
          accountId: "",
          accountName: "",
        });
      }),
    );

    it.effect("treats an explicit empty account selection as no accounts", () =>
      Effect.gen(function* treatsAnExplicitEmptyAccountSelection() {
        yield* add("2024-01-05", 1000);
        const result = yield* forecast({ accounts: [], from: "2024-01-01", to: "2024-01-31" });
        expect(result.dataPoints).toEqual([]);
        expect(result.lowestBalance).toEqual({
          date: "2024-01-01",
          balance: 0,
          accountId: "",
          accountName: "",
        });
      }),
    );

    it.effect("uses the requested range for empty-account results", () =>
      Effect.gen(function* usesTheRequestedRangeForEmpty() {
        expect(
          yield* forecast({ accounts: ["missing-account"], from: "2024-03-01", to: "2024-03-31" }),
        ).toEqual({
          dataPoints: [],
          lowestBalance: { date: "2024-03-01", balance: 0, accountId: "", accountName: "" },
          forecastStartDate: "2024-03-01",
          forecastEndDate: "2024-03-31",
        });
      }),
    );

    it.effect("generates tracking budget forecasts only for tracking budget files", () =>
      Effect.gen(function* generatesTrackingBudgetForecastsOnlyFor() {
        const error = yield* s.fails("forecast_balances", {
          book,
          source: "tracking-budget",
          from: "2024-03-01",
          to: "2024-03-31",
        });

        expect(error.message).toBe("Tracking budget forecasts require a Tracking Budget file.");
        yield* s.call("update_book", { book, budgetType: "tracking" });
        yield* add("2024-01-05", 1000);

        const result = yield* forecast({
          source: "tracking-budget",
          from: "2024-03-01",
          to: "2024-03-31",
        });

        expect(result.dataPoints).toEqual([
          {
            date: "2024-03-31",
            balance: 1000,
            accountId: "tracking-budget",
            accountName: "Tracking Budget",
            transactions: [],
          },
        ]);
      }),
    );

    it.effect("adds a tracking budget's budgeted income and takes its budgeted expenses", () =>
      Effect.gen(function* addsATrackingBudgetSBudgeted() {
        yield* s.call("update_book", { book, budgetType: "tracking" });
        yield* add("2024-01-05", 1000);
        const groups = yield* s.call("list_categories", { book });
        const food = present(present(groups[0]).categories[0]).id;
        const income = present(present(groups.find((group) => group.isIncome)).categories[0]).id;
        yield* s.call("set_budget", { book, month: "2024-04", category: income, amount: 500 });
        yield* s.call("set_budget", { book, month: "2024-04", category: food, amount: 200 });

        const result = yield* forecast({
          source: "tracking-budget",
          from: "2024-03-01",
          to: "2024-05-31",
        });

        expect(result.dataPoints.map((point) => [point.date, point.balance])).toEqual([
          ["2024-03-31", 1000],
          ["2024-04-30", 1300],
          ["2024-05-31", 1300],
        ]);
      }),
    );

    it.effect("ignores reconstructed schedule occurrences before today", () =>
      Effect.gen(function* ignoresReconstructedScheduleOccurrencesBeforeToday() {
        yield* schedule({ amount: -100, date: "2024-01-15", frequency: "monthly" });

        const points = byDate(
          yield* forecast({ accounts: [checking], from: "2024-01-01", to: "2024-04-30" }),
        );

        expect(points["2024-03-14"]).toMatchObject({ balance: 0, transactions: [] });
        expect(points["2024-03-15"]).toMatchObject({
          balance: -100,
          transactions: [{ amount: -100 }],
        });
        expect(points["2024-04-14"]).toMatchObject({ balance: -100, transactions: [] });
        expect(points["2024-04-15"]).toMatchObject({
          balance: -200,
          transactions: [{ amount: -100 }],
        });
      }),
    );

    it.effect("does not double-count daily occurrences with op is posted on the due date", () =>
      Effect.gen(function* doesNotDoubleCountDailyOccurrences() {
        const daily = yield* schedule({ amount: -5000, date: "2024-03-10", frequency: "daily" });
        link(daily.id, (yield* add("2024-03-10", -5000)).id);

        const points = byDate(
          yield* forecast({ accounts: [checking], from: "2024-03-10", to: "2024-03-12" }),
        );

        expect(points["2024-03-10"]).toMatchObject({ balance: -5000, transactions: [] });
        expect(points["2024-03-11"]).toMatchObject({
          balance: -10_000,
          transactions: [{ amount: -5000 }],
        });
        expect(points["2024-03-12"]).toMatchObject({
          balance: -15_000,
          transactions: [{ amount: -5000 }],
        });
      }),
    );

    it.effect(
      "runs the rules on projected transactions, as a rule that moves them to another account",
      () =>
        Effect.gen(function* runsTheRulesOnProjectedTransactions() {
          const savings = (yield* s.call("create_account", { book, name: "Savings" })).id;
          const moved = yield* schedule({ amount: -250, date: "2024-03-20", frequency: "monthly" });
          const db = new DatabaseSync(s.path.join(s.home, "books", `${book}.sqlite`));
          db.prepare(
            `INSERT INTO rules (id, stage, conditions_op, conditions, actions, created_at)
       VALUES ('to-savings', 'post', 'and', ?, ?, 0)`,
          ).run(
            JSON.stringify([{ field: "amount", op: "is", value: -250 }]),
            JSON.stringify([{ op: "set", field: "account", value: savings }]),
          );
          db.close();

          const result = yield* forecast({
            accounts: [checking, savings],
            from: "2024-03-01",
            to: "2024-04-30",
          });

          expect(byDate(result)["2024-03-20"]).toMatchObject({ balance: 0, transactions: [] });
          expect(byDate(result, savings)["2024-03-20"]).toMatchObject({
            balance: -250,
            transactions: [{ amount: -250, scheduleId: moved.id }],
          });
        }),
    );

    it.effect("includes account-less schedules only when asked", () =>
      Effect.gen(function* includesAccountLessSchedulesOnlyWhen() {
        yield* s.call("create_schedule", {
          book,
          amount: -75,
          amountOp: "is",
          date: "2024-03-15",
          frequency: "monthly",
        });

        const combined = (result: Output<"forecast_balances">, date: string) =>
          result.dataPoints
            .filter((point) => point.date === date)
            .reduce((sum, point) => sum + point.balance, 0);

        const included = yield* forecast({
          accounts: [checking],
          from: "2024-03-01",
          to: "2024-03-31",
          includeAccountless: true,
        });

        expect(combined(included, "2024-03-15")).toBe(-75);
        expect(included.lowestBalance).toMatchObject({ date: "2024-03-15", balance: -75 });
        expect(
          included.dataPoints.some((point) => point.accountId === "__unassigned_schedule__"),
        ).toBe(true);

        const excluded = yield* forecast({
          accounts: [checking],
          from: "2024-03-01",
          to: "2024-03-31",
          includeAccountless: false,
        });

        expect(combined(excluded, "2024-03-15")).toBe(0);
        expect(
          excluded.dataPoints.every((point) => point.accountId !== "__unassigned_schedule__"),
        ).toBe(true);
      }),
    );

    it.effect("does not project a recorded occurrence that report filters exclude", () =>
      Effect.gen(function* doesNotProjectARecordedOccurrence() {
        const bill = yield* schedule({ amount: -10_000, date: "2024-03-10", frequency: "monthly" });

        const recorded = yield* s.call("create_transaction", {
          book,
          date: "2024-03-10",
          account: checking,
          amount: -10_000,
          cleared: true,
        });

        link(bill.id, recorded.id);

        const result = yield* forecast({
          accounts: [checking],
          from: "2024-03-01",
          to: "2024-04-30",
          conditions: [{ field: "cleared", op: "is", value: false }],
        });

        const points = byDate(result);
        expect(points["2024-03-10"]).toMatchObject({
          balance: 0,
          recordedAmount: 0,
          transactions: [],
        });
        expect(points["2024-04-10"]).toMatchObject({
          balance: -10_000,
          transactions: [{ amount: -10_000, scheduleId: bill.id }],
        });
      }),
    );

    it.effect("applies standard historical report filters to posted transactions", () =>
      Effect.gen(function* appliesStandardHistoricalReportFiltersTo() {
        yield* s.call("create_transaction", {
          book,
          date: "2024-03-10",
          account: checking,
          amount: -25,
          payee: "Grocery Store",
        });
        yield* s.call("create_transaction", {
          book,
          date: "2024-03-11",
          account: checking,
          amount: -100,
          payee: "Landlord",
        });
        const payees = yield* s.call("list_payees", { book });
        const grocery = present(payees.find((payee) => payee.name === "Grocery Store")).id;

        const result = yield* forecast({
          from: "2024-03-01",
          to: "2024-03-31",
          conditions: [{ field: "payee", op: "is", value: grocery }],
        });

        const points = byDate(result);
        expect(present(points["2024-03-09"]).balance).toBe(0);
        expect(present(points["2024-03-10"]).balance).toBe(-25);
        expect(present(points["2024-03-11"]).balance).toBe(-25);
        expect(present(points["2024-03-31"]).balance).toBe(-25);
      }),
    );

    it.effect("filters future schedule occurrences on the category the schedule sets", () =>
      Effect.gen(function* filtersFutureScheduleOccurrencesOnThe() {
        const groups = yield* s.call("list_categories", { book });
        const food = present(present(groups[0]).categories[0]).id;
        const other = present(present(groups[0]).categories[1]).id;

        const bill = yield* schedule({
          amount: -75,
          date: "2024-03-15",
          frequency: "monthly",
          category: food,
        });

        yield* schedule({ amount: -40, date: "2024-03-16", frequency: "monthly", category: other });

        const points = byDate(
          yield* forecast({
            from: "2024-03-01",
            to: "2024-04-30",
            conditions: [{ field: "category", op: "is", value: food }],
          }),
        );

        expect(points["2024-03-15"]).toMatchObject({
          balance: -75,
          transactions: [{ amount: -75, scheduleId: bill.id }],
        });
        expect(points["2024-03-16"]).toMatchObject({ balance: -75, transactions: [] });
        expect(points["2024-04-15"]).toMatchObject({ balance: -150 });
      }),
    );

    it.effect("restricts accounts by account conditions, but not for mixed or conditions", () =>
      Effect.gen(function* restrictsAccountsByAccountConditionsBut() {
        const savings = (yield* s.call("create_account", { book, name: "Savings" })).id;
        yield* s.call("create_transaction", {
          book,
          date: "2024-03-10",
          account: checking,
          amount: -30,
          payee: "Grocery Store",
        });
        yield* add("2024-03-11", 200, savings);
        const payees = yield* s.call("list_payees", { book });
        const grocery = present(payees.find((payee) => payee.name === "Grocery Store")).id;

        const mixed = yield* forecast({
          from: "2024-03-01",
          to: "2024-03-31",
          conditionsOp: "or",
          conditions: [
            { field: "account", op: "is", value: savings },
            { field: "payee", op: "is", value: grocery },
          ],
        });

        expect(present(byDate(mixed)["2024-03-10"]).balance).toBe(-30);
        expect(present(byDate(mixed, savings)["2024-03-11"]).balance).toBe(200);

        const only = yield* forecast({
          from: "2024-03-01",
          to: "2024-03-31",
          conditions: [{ field: "account", op: "is", value: savings }],
        });

        expect(new Set(only.dataPoints.map((point) => point.accountId))).toEqual(
          new Set([savings]),
        );
      }),
    );
  });
});
