import { Effect } from "effect";
import { beforeEach, describe, expect, it } from "@effect/vitest";
import {
  getNextRunningBalance,
  isBaseCategory,
  summarizeMonthCategories,
} from "../src/reports/budget-analysis.ts";
import { scratch, present } from "./helpers.ts";
import type { BookInput, Overrides, Scratch } from "./helpers.ts";

const row = (id: string, budgeted: number, spent: number, balance: number, carryover = false) => ({
  id,
  budgeted,
  spent,
  balance,
  carryover,
});

describe("Actual's `budget-analysis-spreadsheet.test.ts` on the engine's budget analysis functions, and the report through `budget_analysis_report`.", () => {
  describe("isBaseCategory", () => {
    const visibleExpense = { is_income: 0, hidden: 0 };
    const hiddenExpense = { is_income: 0, hidden: 1 };
    const income = { is_income: 1, hidden: 0 };
    const hiddenIncome = { is_income: 1, hidden: 1 };

    it("keeps visible expense categories, hidden ones only when asked", () => {
      expect(isBaseCategory(visibleExpense, false)).toBe(true);
      expect(isBaseCategory(hiddenExpense, false)).toBe(false);
      expect(isBaseCategory(hiddenExpense, true)).toBe(true);
    });

    it("always leaves out income categories", () => {
      for (const shown of [false, true]) {
        expect(isBaseCategory(income, shown)).toBe(false);
        expect(isBaseCategory(hiddenIncome, shown)).toBe(false);
      }
    });
  });

  describe("summarizeMonthCategories", () => {
    const c1 = [{ id: "c1" }];

    it("reports no budget data for an empty or never-budgeted month", () => {
      const empty = {
        budgeted: 0,
        spent: 0,
        carryoverToNextMonth: 0,
        overspendingThisMonth: 0,
        hasBudgetData: false,
      };

      expect(summarizeMonthCategories([], c1)).toEqual(empty);
      expect(summarizeMonthCategories([row("c1", 0, 0, 0)], c1)).toEqual(empty);
    });

    it("carries a positive balance to the next month", () => {
      expect(summarizeMonthCategories([row("c1", 10_000, -4000, 6000)], c1)).toMatchObject({
        carryoverToNextMonth: 6000,
        overspendingThisMonth: 0,
        hasBudgetData: true,
      });
    });

    it("treats an overspend without carryover as an overspending adjustment", () => {
      expect(summarizeMonthCategories([row("c1", 0, -10_000, -10_000)], c1)).toMatchObject({
        carryoverToNextMonth: 0,
        overspendingThisMonth: -10_000,
        hasBudgetData: true,
      });
    });

    it("carries a negative balance forward when carryover is enabled", () => {
      expect(summarizeMonthCategories([row("c1", 0, -10_000, -10_000, true)], c1)).toMatchObject({
        carryoverToNextMonth: -10_000,
        overspendingThisMonth: 0,
      });
    });

    it("only counts the categories it is given", () => {
      expect(
        summarizeMonthCategories([row("c1", 10_000, 0, 10_000), row("c2", 5000, 0, 5000)], c1),
      ).toMatchObject({ budgeted: 10_000, carryoverToNextMonth: 10_000 });
    });
  });

  describe("getNextRunningBalance", () => {
    it("hands off only what carries over when the month has data", () => {
      expect(
        getNextRunningBalance({
          hasBudgetData: true,
          carryoverToNextMonth: 6000,
          runningBalance: 20_000,
        }),
      ).toBe(6000);
      expect(
        getNextRunningBalance({
          hasBudgetData: true,
          carryoverToNextMonth: 0,
          runningBalance: 20_000,
        }),
      ).toBe(0);
    });

    it("passes the running balance through a run of months with no budget data", () => {
      let runningBalance = 15_000;

      for (let i = 0; i < 6; i += 1) {
        runningBalance = getNextRunningBalance({
          hasBudgetData: false,
          carryoverToNextMonth: 0,
          runningBalance,
        });
      }

      expect(runningBalance).toBe(15_000);
    });

    it("does not carry a non-carryover overspend into later empty months", () => {
      let runningBalance = getNextRunningBalance({
        hasBudgetData: true,
        carryoverToNextMonth: 0,
        runningBalance: 0,
      });

      for (let i = 0; i < 3; i += 1) {
        runningBalance = getNextRunningBalance({
          hasBudgetData: false,
          carryoverToNextMonth: 0,
          runningBalance,
        });
      }

      expect(runningBalance).toBe(0);
    });
  });

  describe("budget_analysis_report", () => {
    let s: Scratch;
    beforeEach(() =>
      Effect.gen(function* setUp() {
        s = yield* scratch;
      }),
    );

    const setup = Effect.fnUntraced(function* setup() {
      const book = (yield* s.call("create_book", { name: "Analysis" })).id;
      const groups = yield* s.call("list_categories", { book });

      const category = (name: string) =>
        groups.flatMap((g) => g.categories).find((c) => c.name === name);

      const checking = yield* s.call("create_account", {
        book,
        name: "Checking",
        balance: 500_000,
        date: "2026-01-01",
      });

      const tx = (input: Overrides<"create_transaction", "account">) =>
        s.call("create_transaction", { book, account: checking.id, ...input });

      const budget = (month: string, id: string, amount: number) =>
        s.call("set_budget", { book, month, category: id, amount });

      return {
        book,
        tx,
        budget,
        food: present(category("Food")).id,
        bills: present(category("Bills")).id,
        savings: present(category("Savings")).id,
        usual: present(groups[0]).id,
      };
    });

    it.effect(
      "runs the balance through the months, resetting overspending that does not carry over",
      () =>
        Effect.gen(function* runsTheBalanceThroughTheMonths() {
          const { book, tx, budget, food, bills } = yield* setup();
          yield* budget("2025-12", food, 5000);
          yield* budget("2026-01", food, 10_000);
          yield* budget("2026-01", bills, 20_000);
          yield* tx({ date: "2026-01-05", amount: -4000, category: food });
          yield* tx({ date: "2026-01-06", amount: -25_000, category: bills });
          yield* budget("2026-02", food, 10_000);
          yield* tx({ date: "2026-02-05", amount: -3000, category: food });

          const report = yield* s.call("budget_analysis_report", {
            book,
            start: "2026-01",
            end: "2026-03",
          });

          expect(report.start).toBe("2026-01-01");
          expect(report.end).toBe("2026-03-31");
          expect(
            report.intervals,
            "December's 50.00 for food carries in; Food's 110.00 carries; bills' -50.00 resets and shows as February's adjustment",
          ).toEqual([
            {
              date: "2026-01",
              budgeted: 30_000,
              spent: -29_000,
              balance: 6000,
              overspendingAdjustment: 0,
            },
            {
              date: "2026-02",
              budgeted: 10_000,
              spent: -3000,
              balance: 18_000,
              overspendingAdjustment: 5000,
            },
            { date: "2026-03", budgeted: 0, spent: 0, balance: 18_000, overspendingAdjustment: 0 },
          ]);
          expect(report).toMatchObject({
            totalBudgeted: 40_000,
            totalSpent: -32_000,
            totalOverspendingAdjustment: 5000,
            finalOverspendingAdjustment: 0,
            endingBalance: 18_000,
          });
        }),
    );

    it.effect("carries negative balances of categories that roll overspending over", () =>
      Effect.gen(function* carriesNegativeBalancesOfCategoriesThat() {
        const { book, tx, food } = yield* setup();
        yield* s.call("set_carryover", { book, month: "2026-01", category: food, carryover: true });
        yield* tx({ date: "2026-01-05", amount: -4000, category: food });

        const report = yield* s.call("budget_analysis_report", {
          book,
          start: "2026-01",
          end: "2026-02",
        });

        expect(report.intervals.map((i) => [i.balance, i.overspendingAdjustment])).toEqual([
          [-4000, 0],
          [-4000, 0],
        ]);
        expect(report.finalOverspendingAdjustment).toBe(0);
      }),
    );

    it.effect("starts from what the month before the range carries over", () =>
      Effect.gen(function* startsFromWhatTheMonthBefore() {
        const { book, budget, food } = yield* setup();
        yield* budget("2026-01", food, 10_000);

        const report = yield* s.call("budget_analysis_report", {
          book,
          start: "2026-02",
          end: "2026-02",
        });

        expect(report.intervals[0]).toMatchObject({ budgeted: 0, balance: 10_000 });
      }),
    );

    it.effect(
      "counts only the categories the category filters name, and hidden ones when asked",
      () =>
        Effect.gen(function* countsOnlyTheCategoriesTheCategory() {
          const { book, budget, food, bills, savings, usual } = yield* setup();
          yield* budget("2026-01", food, 10_000);
          yield* budget("2026-01", bills, 20_000);
          yield* budget("2026-01", savings, 40_000);

          const run = (input: Partial<BookInput<"budget_analysis_report">>) =>
            s.call("budget_analysis_report", { book, start: "2026-01", end: "2026-01", ...input });

          expect((yield* run({})).totalBudgeted).toBe(70_000);
          const one = yield* run({ conditions: [{ field: "category", op: "is", value: food }] });
          expect(one.totalBudgeted).toBe(10_000);

          const group = yield* run({
            conditions: [{ field: "category_group", op: "is", value: usual }],
          });

          expect(group.totalBudgeted).toBe(30_000);

          const either = yield* run({
            conditions: [
              { field: "category", op: "is", value: food },
              { field: "category", op: "contains", value: "sav" },
            ],
            conditionsOp: "or",
          });

          expect(either.totalBudgeted).toBe(50_000);

          const both = yield* run({
            conditions: [
              { field: "category", op: "is", value: food },
              { field: "category", op: "contains", value: "sav" },
            ],
          });

          expect(both.totalBudgeted).toBe(0);
          const payee = yield* run({ conditions: [{ field: "payee", op: "is", value: "x" }] });
          expect(payee.totalBudgeted, "Conditions on other fields do not apply.").toBe(70_000);

          yield* s.call("update_category", { book, id: savings, hidden: true });
          expect((yield* run({})).totalBudgeted).toBe(30_000);
          expect((yield* run({ showHiddenCategories: true })).totalBudgeted).toBe(70_000);
        }),
    );
  });
});
