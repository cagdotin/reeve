import { Effect } from "effect";
import { beforeEach, describe, expect, it } from "@effect/vitest";
import { scratch, present } from "./helpers.ts";
import type { BookInput, Overrides, RuleCondition, Scratch } from "./helpers.ts";

let s: Scratch;

beforeEach(() =>
  Effect.gen(function* setUp() {
    s = yield* scratch;
  }),
);

const setup = Effect.fnUntraced(function* setup() {
  const book = (yield* s.call("create_book", { name: "Reports" })).id;
  const groups = yield* s.call("list_categories", { book });
  const [usual] = groups;

  const category = (name: string) =>
    groups.flatMap((g) => g.categories).find((c) => c.name === name);

  const food = category("Food");
  const bills = category("Bills");
  const income = category("Income");
  const savings = category("Savings");

  const checking = yield* s.call("create_account", {
    book,
    name: "Checking",
    balance: 100_000,
    date: "2026-01-01",
  });

  const card = yield* s.call("create_account", { book, name: "Visa", type: "liability" });

  const brokerage = yield* s.call("create_account", {
    book,
    name: "Brokerage",
    onBudget: false,
    balance: 500_000,
    date: "2026-01-01",
  });

  const tx = (input: Overrides<"create_transaction", "account">) =>
    s.call("create_transaction", { book, account: checking.id, ...input });

  return { book, usual, food, bills, income, savings, checking, card, brokerage, tx };
});

describe("net worth", () => {
  it.effect("sums each account's balance per month, splitting assets and debt", () =>
    Effect.gen(function* sumsEachAccountSBalancePer() {
      const { book, food, checking, card, brokerage, tx } = yield* setup();
      yield* tx({
        date: "2026-02-10",
        amount: -20_000,
        payee: "Grocer",
        category: present(food).id,
      });
      yield* tx({
        date: "2026-03-05",
        amount: -30_000,
        account: card.id,
        category: present(food).id,
      });
      yield* tx({ date: "2026-03-20", amount: -10_000, transferAccount: card.id });

      const report = yield* s.call("net_worth_report", { book, start: "2026-01", end: "2026-03" });
      expect(report.start, "A transfer between two accounts in the report changes nothing.").toBe(
        "2026-01-01",
      );
      expect(report.points.map((p) => p.date)).toEqual(["2026-01", "2026-02", "2026-03"]);
      expect(report.points.map((p) => p.netWorth)).toEqual([600_000, 580_000, 550_000]);
      expect(report.points[2]).toMatchObject({
        assets: 570_000,
        debt: 20_000,
        change: -30_000,
        balances: { [checking.id]: 70_000, [card.id]: -20_000, [brokerage.id]: 500_000 },
      });
      expect(present(report.points[0]).change).toBe(600_000);
      expect(report.totalChange).toBe(-50_000);
      expect(report).toMatchObject({ netWorth: 550_000, lowest: 550_000, highest: 600_000 });
      expect(report.accounts.map((a) => a.name)).toEqual(["Checking", "Visa", "Brokerage"]);
    }),
  );

  it.effect("starts one interval before the range when older transactions exist", () =>
    Effect.gen(function* startsOneIntervalBeforeTheRange() {
      const { book, food, tx } = yield* setup();
      yield* tx({ date: "2026-03-10", amount: -5000, category: present(food).id });
      const report = yield* s.call("net_worth_report", { book, start: "2026-03", end: "2026-04" });
      expect(report.start).toBe("2026-02-01");
      expect(report.points.map((p) => [p.date, p.netWorth, p.change])).toEqual([
        ["2026-02", 600_000, 0],
        ["2026-03", 595_000, -5000],
        ["2026-04", 595_000, 0],
      ]);
    }),
  );

  it.effect(
    "filters accounts and transactions, and counts a transfer out of the set as a loss",
    () =>
      Effect.gen(function* filtersAccountsAndTransactionsAndCounts() {
        const { book, checking, brokerage, tx } = yield* setup();
        yield* tx({ date: "2026-02-01", amount: -10_000, transferAccount: brokerage.id });

        const report = yield* s.call("net_worth_report", {
          book,
          start: "2026-01",
          end: "2026-02",
          accounts: [checking.id],
        });

        expect(report.points.map((p) => p.netWorth)).toEqual([100_000, 90_000]);

        const filtered = yield* s.call("net_worth_report", {
          book,
          start: "2026-01",
          end: "2026-02",
          conditions: [{ field: "account", op: "offBudget" }],
        });

        expect(filtered.points.map((p) => p.netWorth)).toEqual([500_000, 510_000]);
      }),
  );

  it.effect("reports by day, week and year", () =>
    Effect.gen(function* reportsByDayWeekAndYear() {
      const { book, food, tx } = yield* setup();
      yield* tx({ date: "2026-01-03", amount: -1000, category: present(food).id });

      const daily = yield* s.call("net_worth_report", {
        book,
        start: "2026-01",
        end: "2026-01",
        interval: "Daily",
      });

      expect(daily.points).toHaveLength(31);
      expect(daily.points.slice(0, 3).map((p) => p.netWorth)).toEqual([600_000, 600_000, 599_000]);

      const weekly = yield* s.call("net_worth_report", {
        book,
        start: "2026-01",
        end: "2026-01",
        interval: "Weekly",
      });

      expect(
        present(weekly.points[0]).date,
        "2025-12-28 is the Sunday the week of 2026-01-01 starts on.",
      ).toBe("2025-12-28");
      expect(weekly.points.map((p) => p.netWorth)).toEqual([
        599_000, 599_000, 599_000, 599_000, 599_000,
      ]);

      const yearly = yield* s.call("net_worth_report", {
        book,
        start: "2026-01",
        end: "2026-06",
        interval: "Yearly",
      });

      expect(yearly.points.map((p) => [p.date, p.netWorth])).toEqual([["2026", 599_000]]);
    }),
  );
});

describe("cash flow", () => {
  it.effect("splits budget money into income, expenses and transfers", () =>
    Effect.gen(function* splitsBudgetMoneyIntoIncomeExpenses() {
      const { book, food, income, card, brokerage, tx } = yield* setup();
      yield* tx({
        date: "2026-02-01",
        amount: 250_000,
        payee: "Employer",
        category: present(income).id,
      });
      yield* tx({ date: "2026-02-03", amount: -12_000, category: present(food).id });
      yield* tx({ date: "2026-02-04", amount: -5000, transferAccount: card.id });
      yield* tx({ date: "2026-02-05", amount: -40_000, transferAccount: brokerage.id });
      yield* tx({ date: "2026-02-06", amount: -3000, account: brokerage.id, category: null });

      const report = yield* s.call("cash_flow_report", { book, start: "2026-02", end: "2026-02" });
      expect(report.interval).toBe("Daily");
      expect(report.startingBalance).toBe(100_000);
      expect(
        report,
        "Between budget accounts a transfer nets out; to the brokerage it leaves the budget",
      ).toMatchObject({
        totalIncome: 250_000,
        totalExpenses: -12_000,
        totalTransfers: -40_000,
        balance: 298_000,
      });
      expect(report.points).toHaveLength(28);
      expect(report.points[0]).toMatchObject({
        date: "2026-02-01",
        income: 250_000,
        balance: 350_000,
      });
      expect(report.totalChange).toBe(298_000 - 350_000);

      const monthly = yield* s.call("cash_flow_report", {
        book,
        start: "2026-01",
        end: "2026-06",
      });

      expect(monthly.interval).toBe("Monthly");
      expect(monthly.startingBalance).toBe(0);
      expect(monthly.points.map((p) => [p.date, p.income, p.expenses])).toEqual([
        ["2026-01", 100_000, 0],
        ["2026-02", 250_000, -12_000],
        ["2026-03", 0, 0],
        ["2026-04", 0, 0],
        ["2026-05", 0, 0],
        ["2026-06", 0, 0],
      ]);

      const withoutTransfers = yield* s.call("cash_flow_report", {
        book,
        start: "2026-02",
        end: "2026-02",
        conditions: [{ field: "transfer", op: "is", value: false }],
      });

      expect(withoutTransfers.totalTransfers).toBe(0);
    }),
  );
});

describe("spending", () => {
  it.effect(
    "compares cumulative spending per day with last month, the average and the budget",
    () =>
      Effect.gen(function* comparesCumulativeSpendingPerDayWith() {
        const { book, food, bills, income, tx } = yield* setup();
        yield* tx({ date: "2026-03-02", amount: -9000, category: present(food).id });
        yield* tx({ date: "2026-04-05", amount: -6000, category: present(food).id });
        yield* tx({ date: "2026-05-01", amount: -3000, category: present(bills).id });
        yield* tx({ date: "2026-05-02", amount: 50_000, category: present(income).id });
        yield* tx({ date: "2026-06-02", amount: -1000, category: present(food).id });
        yield* tx({ date: "2026-06-30", amount: -2000, category: present(food).id });
        yield* s.call("set_budget", {
          book,
          month: "2026-06",
          category: present(food).id,
          amount: 30_000,
        });

        const report = yield* s.call("spending_report", {
          book,
          compare: "2026-06",
          compareTo: "2026-05",
        });

        expect(report.averageRange).toEqual({
          startMonth: "2026-03",
          endMonth: "2026-05",
          months: ["2026-03", "2026-04", "2026-05"],
        });
        const day = (d: string) => report.days.find((each) => each.day === d);
        expect(day("01")).toMatchObject({ compare: 0, compareTo: -3000, average: -1000 });
        expect(day("02")).toMatchObject({ compare: -1000, compareTo: -3000, average: -4000 });
        expect(day("05")).toMatchObject({ average: -6000 });
        expect(day("28"), "Day 28 takes the rest of the month.").toMatchObject({
          compare: -3000,
          compareTo: -3000,
          budget: -30_000,
        });
        expect(present(present(day("28")).months["2026-06"]).daily).toBe(-2000);
        expect(present(day("01")).budget).toBe(-1000);
        expect(report.totalTotals).toBe(-21_000);
        const foodRow = report.categories.find((c) => c.id === present(food).id);
        expect(foodRow).toMatchObject({
          compare: -3000,
          compareTo: 0,
          average: -5000,
          budgeted: 30_000,
        });
      }),
  );

  it.effect(
    "lists the transactions behind a category's figure, counting a split by its lines",
    () =>
      Effect.gen(function* listsTheTransactionsBehindACategory() {
        const { book, food, bills, card, brokerage, tx } = yield* setup();

        const groceries = yield* tx({
          date: "2026-06-03",
          amount: -4200,
          payee: "Grocer",
          category: present(food).id,
        });

        const split = yield* tx({
          date: "2026-06-04",
          amount: -10_000,
          payee: "Market",
          splits: [
            { amount: -3000, category: present(food).id },
            { amount: -2500, category: present(food).id },
            { amount: -4500, category: present(bills).id },
          ],
        });

        const onCard = yield* s.call("create_transaction", {
          book,
          account: card.id,
          date: "2026-06-10",
          amount: -1800,
          payee: "Grocer",
          category: present(food).id,
        });

        const refund = yield* tx({
          date: "2026-06-12",
          amount: 700,
          payee: "Grocer",
          category: present(food).id,
        });

        const toBrokerage = yield* tx({
          date: "2026-06-15",
          amount: -20_000,
          transferAccount: brokerage.id,
          category: present(food).id,
        });

        yield* s.call("create_transaction", {
          book,
          account: brokerage.id,
          date: "2026-06-16",
          amount: -900,
          category: present(food).id,
        });
        yield* s.call("create_account", { book, name: "Cash", balance: 5000, date: "2026-06-01" });
        yield* tx({ date: "2026-05-30", amount: -600, category: present(food).id });

        const report = yield* s.call("spending_report", { book, compare: "2026-06" });
        const figure = present(report.categories.find((c) => c.id === present(food).id)).compare;

        const records = yield* s.call("spending_transactions", {
          book,
          category: present(food).id,
          month: "2026-06",
        });

        expect(figure, "grocer, the split's food lines, the card, the refund, the transfer").toBe(
          -4200 - 5500 - 1800 + 700 - 20_000,
        );
        expect(records.total, "the rows sum to the report's figure").toBe(figure);
        const counted = new Map(records.rows.map((r) => [r.row.transactionId, r.counted]));
        expect(counted.get(groceries.id)).toBe(-4200);
        expect(counted.get(split.id), "a split counts only its food lines").toBe(-5500);
        expect(counted.get(onCard.id), "a second budget account counts").toBe(-1800);
        expect(counted.get(refund.id), "a refund lowers the figure").toBe(700);
        expect(
          counted.get(toBrokerage.id),
          "a transfer off the budget counts against its category",
        ).toBe(-20_000);
        expect(records.rows, "nothing else: not May, not the opening balance").toHaveLength(5);
        expect(
          present(records.rows.find((r) => r.row.transactionId === split.id)).row.amount,
          "the row keeps the whole split's amount",
        ).toBe(-10_000);
        expect(
          records.rows.every((r) => r.row.accountId !== brokerage.id),
          "off-budget activity is not spending",
        ).toBe(true);

        const filtered = yield* s.call("spending_transactions", {
          book,
          category: present(food).id,
          month: "2026-06",
          conditions: [{ field: "account", op: "is", value: card.id }],
        });

        const filteredReport = yield* s.call("spending_report", {
          book,
          compare: "2026-06",
          conditions: [{ field: "account", op: "is", value: card.id }],
        });

        expect(filtered.total).toBe(
          present(filteredReport.categories.find((c) => c.id === present(food).id)).compare,
        );
        expect(filtered.rows.map((r) => r.row.transactionId)).toEqual([onCard.id]);
      }),
  );

  it.effect(
    "budgets only the categories the filters name (Actual's getSpendingBudgetFilters)",
    () =>
      Effect.gen(function* budgetsOnlyTheCategoriesTheFilters() {
        const { book, food, bills, income, usual } = yield* setup();
        yield* s.call("update_book", { book, budgetType: "tracking" });
        yield* s.call("set_budget", {
          book,
          month: "2026-06",
          category: present(food).id,
          amount: 30_000,
        });
        yield* s.call("set_budget", {
          book,
          month: "2026-06",
          category: present(bills).id,
          amount: 60_000,
        });
        yield* s.call("set_budget", {
          book,
          month: "2026-06",
          category: present(income).id,
          amount: 90_000,
        });

        const budget = Effect.fnUntraced(function* budget(conditions: RuleCondition[]) {
          return present(
            (yield* s.call("spending_report", { book, compare: "2026-06", conditions })).days.at(
              -1,
            ),
          ).budget;
        });

        expect(yield* budget([])).toBe(-90_000);
        expect(yield* budget([{ field: "account", op: "is", value: "x" }])).toBe(-90_000);
        expect(
          yield* budget([
            { field: "category", op: "oneOf", value: [present(food).id, present(income).id] },
          ]),
        ).toBe(-30_000);
        expect(
          yield* budget([{ field: "category_group", op: "is", value: present(usual).id }]),
        ).toBe(-90_000);
        expect(yield* budget([{ field: "category", op: "contains", value: "bil" }])).toBe(-60_000);
      }),
  );

  it.effect("leaves out opening balances, as Actual books them to an income category", () =>
    Effect.gen(function* leavesOutOpeningBalancesAsActual() {
      const { book, food, tx } = yield* setup();
      yield* s.call("create_account", {
        book,
        name: "Savings account",
        balance: 250_000,
        date: "2026-06-15",
      });
      yield* s.call("create_account", {
        book,
        name: "Store card",
        type: "liability",
        balance: -45_000,
        date: "2026-06-15",
      });
      yield* tx({ date: "2026-06-20", amount: -2000, category: present(food).id });
      const report = yield* s.call("spending_report", { book, compare: "2026-06" });
      expect(present(report.days.at(-1)).compare).toBe(-2000);
    }),
  );
});

describe("summary", () => {
  it.effect("sums and averages the matching transactions", () =>
    Effect.gen(function* sumsAndAveragesTheMatchingTransactions() {
      const { book, food, bills, tx } = yield* setup();
      yield* tx({ date: "2026-02-10", amount: -6000, category: present(food).id });
      yield* tx({ date: "2026-03-10", amount: -3000, category: present(food).id });
      yield* tx({ date: "2026-03-11", amount: -3000, category: present(bills).id });

      const base = {
        book,
        start: "2026-02",
        end: "2026-03",
        conditions: [{ field: "amount", op: "lt", value: 0 }] satisfies RuleCondition[],
      };

      expect(yield* s.call("summary_report", base)).toMatchObject({
        start: "2026-02-01",
        end: "2026-03-31",
        total: -12_000,
        dividend: -12_000,
        divisor: 0,
      });
      expect(yield* s.call("summary_report", { ...base, content: "avgPerTransact" })).toMatchObject(
        {
          total: -4000,
          divisor: 3,
        },
      );
      expect(yield* s.call("summary_report", { ...base, content: "avgPerMonth" })).toMatchObject({
        total: -6000,
        divisor: 2,
      });
      const yearly = yield* s.call("summary_report", { ...base, content: "avgPerYear" });
      expect(yearly.divisor).toBeCloseTo(59 / 365.25);

      const share = yield* s.call("summary_report", {
        ...base,
        content: "percentage",
        conditions: [{ field: "category", op: "is", value: present(food).id }],
        divisorConditions: [{ field: "amount", op: "lt", value: 0 }],
      });

      expect(share).toMatchObject({ total: 75, dividend: -9000, divisor: -12_000 });
    }),
  );

  it.effect("counts both sides of a transfer, as Actual's summary does", () =>
    Effect.gen(function* countsBothSidesOfATransfer() {
      const { book, card, tx } = yield* setup();
      yield* tx({ date: "2026-02-10", amount: -6000, transferAccount: card.id });

      const report = yield* s.call("summary_report", {
        book,
        start: "2026-02",
        end: "2026-02",
        content: "avgPerTransact",
      });

      expect(report).toMatchObject({ total: 0, dividend: 0, divisor: 2 });
    }),
  );
});

describe("calendar", () => {
  it.effect("gives each day's income and expenses in whole weeks", () =>
    Effect.gen(function* givesEachDaySIncomeAnd() {
      const { book, food, income, tx } = yield* setup();
      yield* tx({ date: "2026-02-02", amount: -3000, category: present(food).id });
      yield* tx({ date: "2026-02-02", amount: -1000, category: present(food).id });
      yield* tx({ date: "2026-02-20", amount: 8000, category: present(income).id });
      const report = yield* s.call("calendar_report", { book, start: "2026-02", end: "2026-02" });
      const [month] = report.months;
      expect(month).toMatchObject({ month: "2026-02", totalIncome: 8000, totalExpense: 4000 });
      expect(
        present(month).days,
        "February 2026 starts on a Sunday and fills four weeks exactly.",
      ).toHaveLength(28);
      expect(present(month).days[1]).toMatchObject({
        date: "2026-02-02",
        inMonth: true,
        expense: 4000,
        expenseSize: 100,
      });
      expect(present(month).days[19]).toMatchObject({ income: 8000, incomeSize: 100 });

      const {
        months: [march],
      } = yield* s.call("calendar_report", { book, start: "2026-03", end: "2026-03" });

      expect(present(march).days).toHaveLength(35);
    }),
  );
});

const custom = (book: string, input: Partial<BookInput<"run_custom_report">>) =>
  s.call("run_custom_report", {
    book,
    isDateStatic: true,
    startDate: "2026-02-01",
    endDate: "2026-03-31",
    ...input,
  });

describe("custom reports", () => {
  it.effect("groups payments by category with the buckets of uncategorized money", () =>
    Effect.gen(function* groupsPaymentsByCategoryWithThe() {
      const { book, food, bills, card, brokerage, tx } = yield* setup();
      yield* tx({ date: "2026-02-03", amount: -12_000, category: present(food).id });
      yield* tx({ date: "2026-03-03", amount: -8000, category: present(food).id });
      yield* tx({ date: "2026-03-04", amount: -3000, category: present(bills).id });
      yield* tx({ date: "2026-03-05", amount: -2000 });
      yield* tx({ date: "2026-03-06", amount: -1000, transferAccount: card.id });
      yield* tx({ date: "2026-03-07", amount: -500, account: brokerage.id });

      const report = yield* custom(book, {});
      expect(report.groups.map((g) => [g.name, g.totalDebts])).toEqual([
        ["Food", -20_000],
        ["Bills", -3000],
        ["Uncategorized", -2000],
        ["Transfers", -1000],
      ]);
      expect(present(report.groups[0]).intervals.map((i) => [i.date, i.totalDebts])).toEqual([
        ["2026-02", -12_000],
        ["2026-03", -8000],
      ]);
      expect(report.intervals.map((i) => i.totalDebts)).toEqual([-12_000, -14_000]);
      expect(present(report.intervals[1]).stacked[present(food).id]).toBe(8000);
      expect(report.totalDebts).toBe(-26_000);

      const withOffBudget = yield* custom(book, { showOffBudget: true });
      expect(
        present(withOffBudget.groups.find((g) => g.uncategorizedId === "off_budget")).totalDebts,
      ).toBe(-500);
      const withoutUncategorized = yield* custom(book, { showUncategorized: false });
      expect(withoutUncategorized.groups.map((g) => g.name)).toEqual(["Food", "Bills"]);

      const grouped = yield* custom(book, { groupBy: "Group" });
      expect(grouped.groups.map((g) => [g.name, g.totalDebts])).toEqual([
        ["Usual Expenses", -23_000],
        ["Uncategorized & Off budget", -3000],
      ]);
      expect(present(present(grouped.groupedData[0]).categories).map((c) => c.name)).toEqual([
        "Food",
        "Bills",
      ]);
    }),
  );

  it.effect("offers each balance type, sorting and empty rows", () =>
    Effect.gen(function* offersEachBalanceTypeSortingAnd() {
      const { book, food, bills, income, tx } = yield* setup();
      yield* tx({ date: "2026-02-03", amount: -12_000, category: present(food).id });
      yield* tx({ date: "2026-02-04", amount: 2000, category: present(food).id });
      yield* tx({ date: "2026-02-05", amount: 5000, category: present(bills).id });
      yield* tx({ date: "2026-02-06", amount: 90_000, category: present(income).id });

      const totals = Effect.fnUntraced(function* totals(
        balanceType: NonNullable<BookInput<"run_custom_report">["balanceType"]>,
        sortBy: BookInput<"run_custom_report">["sortBy"] = "desc",
      ) {
        return (yield* custom(book, { balanceType, sortBy })).groups.map((g) => [
          g.name,
          g.totalTotals,
        ]);
      });

      expect(yield* totals("Payment")).toEqual([["Food", -10_000]]);
      expect(yield* totals("Deposit")).toEqual([
        ["Income", 90_000],
        ["Bills", 5000],
        ["Food", -10_000],
      ]);
      expect(yield* totals("Net", "asc")).toEqual([
        ["Food", -10_000],
        ["Bills", 5000],
        ["Income", 90_000],
      ]);
      expect(yield* totals("Net Payment")).toEqual([["Food", -10_000]]);
      expect(yield* totals("Net Deposit", "name")).toEqual([
        ["Bills", 5000],
        ["Income", 90_000],
      ]);
      const all = yield* custom(book, { showEmpty: true });
      expect(all.groups.length).toBeGreaterThan(5);
    }),
  );

  it.effect("hides hidden categories unless asked", () =>
    Effect.gen(function* hidesHiddenCategoriesUnlessAsked() {
      const { book, food, bills, tx } = yield* setup();
      yield* s.call("update_category", { book, id: present(bills).id, hidden: true });
      yield* tx({ date: "2026-02-03", amount: -100, category: present(food).id });
      yield* tx({ date: "2026-02-03", amount: -200, category: present(bills).id });

      const names = Effect.fnUntraced(function* names(showHiddenCategories: boolean) {
        return (yield* custom(book, { showHiddenCategories })).groups.map((g) => g.name);
      });

      expect(yield* names(true)).toEqual(["Bills", "Food"]);
      expect(yield* names(false)).toEqual(["Food"]);
    }),
  );

  it.effect("groups by payee, with a transfer's account as its payee, and by account", () =>
    Effect.gen(function* groupsByPayeeWithATransfer() {
      const { book, food, card, checking, tx } = yield* setup();
      yield* tx({ date: "2026-02-03", amount: -100, payee: "Grocer", category: present(food).id });
      yield* tx({ date: "2026-02-04", amount: -300, payee: "Grocer", category: present(food).id });
      yield* tx({ date: "2026-02-05", amount: -200, transferAccount: card.id });
      const payees = yield* custom(book, { groupBy: "Payee", balanceType: "Net" });
      expect(payees.groups.map((g) => [g.name, g.totalTotals])).toEqual([
        ["Checking", 200],
        ["Visa", -200],
        ["Grocer", -400],
      ]);
      const accounts = yield* custom(book, { groupBy: "Account", balanceType: "Net" });
      expect(accounts.groups.map((g) => [g.id, g.totalTotals])).toEqual([
        [card.id, 200],
        [checking.id, -600],
      ]);
    }),
  );

  it.effect("rolls up weeks, quarters and years and trims empty intervals", () =>
    Effect.gen(function* rollsUpWeeksQuartersAndYears() {
      const { book, food, tx } = yield* setup();
      yield* tx({ date: "2026-01-15", amount: -50, category: present(food).id });
      yield* tx({ date: "2026-03-01", amount: -25, category: present(food).id });
      yield* tx({ date: "2026-04-10", amount: -10, category: present(food).id });
      yield* tx({ date: "2026-09-30", amount: -5, category: present(food).id });

      const quarterly = yield* custom(book, {
        startDate: "2026-01-01",
        endDate: "2026-09-30",
        interval: "Quarterly",
      });

      expect(
        quarterly.intervals.map((i) => [i.date, i.totalDebts, i.intervalEndDate]),
        "Actual's custom-spreadsheet test: monthly rows roll up into calendar quarters.",
      ).toEqual([
        ["2026-01", -75, "2026-03-31"],
        ["2026-04", -10, "2026-06-30"],
        ["2026-07", -5, "2026-09-30"],
      ]);
      expect(quarterly.totalDebts).toBe(-90);

      const weekly = yield* custom(book, {
        startDate: "2026-02-22",
        endDate: "2026-03-14",
        interval: "Weekly",
      });

      expect(weekly.intervals.map((i) => [i.date, i.totalDebts])).toEqual([
        ["2026-02-22", 0],
        ["2026-03-01", -25],
        ["2026-03-08", 0],
      ]);

      const trimmed = yield* custom(book, {
        startDate: "2025-11-01",
        endDate: "2026-12-31",
        interval: "Monthly",
        trimIntervals: true,
      });

      expect(trimmed.intervals.map((i) => i.date)).toEqual([
        "2026-01",
        "2026-02",
        "2026-03",
        "2026-04",
        "2026-05",
        "2026-06",
        "2026-07",
        "2026-08",
        "2026-09",
      ]);

      const yearly = yield* custom(book, {
        startDate: "2025-01-01",
        endDate: "2026-12-31",
        interval: "Yearly",
      });

      expect(yearly.intervals.map((i) => [i.date, i.totalDebts])).toEqual([
        ["2025", 0],
        ["2026", -90],
      ]);
    }),
  );

  it.effect("buckets by the scope's tags (Actual's tag group tests)", () =>
    Effect.gen(function* bucketsByTheScopeSTags() {
      const { book, food, tx } = yield* setup();
      const red = yield* s.call("create_tag", { book, tag: "red" });
      yield* s.call("create_tag", { book, tag: "circle" });
      yield* tx({
        date: "2026-02-01",
        amount: -100,
        notes: "#red #circle",
        category: present(food).id,
      });
      yield* tx({ date: "2026-02-02", amount: -50, notes: "#red", category: present(food).id });
      yield* tx({ date: "2026-03-02", amount: -25, notes: "#red", category: present(food).id });
      yield* tx({ date: "2026-03-03", amount: -10, notes: "lunch", category: present(food).id });
      const report = yield* custom(book, { groupBy: "Tag", showEmpty: true });
      expect(Object.fromEntries(report.groups.map((g) => [g.name, g.totalDebts]))).toEqual({
        "#circle": 0,
        "#circle + #red": -100,
        "#red": -75,
        Untagged: -10,
      });

      const selected = yield* custom(book, {
        groupBy: "Tag",
        tagScope: { mode: "selected", tagIds: [red.id] },
      });

      expect(Object.fromEntries(selected.groups.map((g) => [g.name, g.totalDebts]))).toEqual({
        "#red": -175,
        Untagged: -10,
      });

      const error = yield* s.fails("run_custom_report", {
        book,
        groupBy: "Tag",
        balanceType: "Budgeted",
      });

      expect(error.message).toBe("Budgeted reports cannot be split by tags.");
    }),
  );

  it.effect("reports what is budgeted", () =>
    Effect.gen(function* reportsWhatIsBudgeted() {
      const { book, food, bills } = yield* setup();
      yield* s.call("set_budget", {
        book,
        month: "2026-02",
        category: present(food).id,
        amount: 40_000,
      });
      yield* s.call("set_budget", {
        book,
        month: "2026-03",
        category: present(food).id,
        amount: 30_000,
      });
      yield* s.call("set_budget", {
        book,
        month: "2026-03",
        category: present(bills).id,
        amount: 10_000,
      });
      const report = yield* custom(book, { balanceType: "Budgeted" });
      expect(report.groups.map((g) => [g.name, g.totalTotals])).toEqual([
        ["Food", 70_000],
        ["Bills", 10_000],
      ]);
      expect(report.intervals.map((i) => i.totalTotals)).toEqual([40_000, 40_000]);
    }),
  );

  it.effect("filters with rule conditions", () =>
    Effect.gen(function* filtersWithRuleConditions() {
      const { book, food, bills, tx } = yield* setup();
      yield* tx({
        date: "2026-02-03",
        amount: -1200,
        payee: "Grocer",
        category: present(food).id,
        notes: "#weekly shop",
      });
      yield* tx({
        date: "2026-02-04",
        amount: -3000,
        payee: "Power Co",
        category: present(bills).id,
      });
      yield* tx({ date: "2026-03-04", amount: -1000, payee: "Grocer", category: present(food).id });

      const total = Effect.fnUntraced(function* total(
        conditions: readonly RuleCondition[],
        conditionsOp: "and" | "or" = "and",
      ) {
        return (yield* custom(book, { conditions, conditionsOp })).totalDebts;
      });

      expect(yield* total([{ field: "payee", op: "contains", value: "groc" }])).toBe(-2200);
      expect(yield* total([{ field: "notes", op: "hasTags", value: "#weekly" }])).toBe(-1200);
      expect(yield* total([{ field: "notes", op: "contains", value: "SHOP" }])).toBe(-1200);
      expect(yield* total([{ field: "date", op: "is", value: "2026-03" }])).toBe(-1000);
      expect(yield* total([{ field: "date", op: "gte", value: "2026-02-04" }])).toBe(-4000);
      expect(yield* total([{ field: "amount", op: "isapprox", value: -1150 }])).toBe(-1200);
      expect(yield* total([{ field: "amount_outflow", op: "gt", value: 1500 }])).toBe(-3000);
      expect(
        yield* total([{ field: "amount", op: "isbetween", value: { num1: -1100, num2: -900 } }]),
      ).toBe(-1000);
      expect(yield* total([{ field: "category", op: "notOneOf", value: [present(food).id] }])).toBe(
        -3000,
      );
      expect(yield* total([{ field: "payee", op: "matches", value: "^Power" }])).toBe(-3000);
      expect(
        yield* total(
          [
            { field: "category", op: "is", value: present(bills).id },
            { field: "date", op: "is", value: "2026-03-04" },
          ],
          "or",
        ),
      ).toBe(-4000);
      expect(yield* total([{ field: "category", op: "oneOf", value: [] }])).toBe(0);
    }),
  );

  it.effect("saves, runs, renames and deletes report definitions", () =>
    Effect.gen(function* savesRunsRenamesAndDeletesReport() {
      const { book, food, tx } = yield* setup();
      yield* tx({ date: "2026-02-03", amount: -1200, category: present(food).id });

      const saved = yield* s.call("create_custom_report", {
        book,
        name: "Food",
        isDateStatic: true,
        startDate: "2026-02-01",
        endDate: "2026-02-28",
        groupBy: "Payee",
      });

      expect(saved).toMatchObject({ name: "Food", groupBy: "Payee", balanceType: "Payment" });
      expect((yield* s.fails("create_custom_report", { book, name: "Food" })).message).toBe(
        "There is already a report named Food",
      );
      expect(
        (yield* s.fails("create_custom_report", {
          book,
          name: "X",
          groupBy: "Tag",
          balanceType: "Budgeted",
        })).message,
      ).toBe("Budgeted reports cannot be split by tags.");
      const run = yield* s.call("run_custom_report", { book, id: saved.id, groupBy: "Category" });
      expect(run.groups.map((g) => g.name)).toEqual(["Food"]);
      yield* s.call("create_custom_report", { book, name: "another" });

      const renamed = yield* s.call("update_custom_report", {
        book,
        id: saved.id,
        name: "Groceries",
      });

      expect(renamed).toMatchObject({ name: "Groceries", groupBy: "Payee" });
      expect((yield* s.call("list_custom_reports", { book })).map((r) => r.name)).toEqual([
        "another",
        "Groceries",
      ]);
      const [page] = yield* s.call("list_dashboard_pages", { book });

      const widget = yield* s.call("add_widget", {
        book,
        pageId: present(page).id,
        type: "custom-report",
        reportId: saved.id,
      });

      yield* s.call("delete_custom_report", {
        book,
        id: saved.id,
        expectedPlacementIds: [widget.id],
      });
      expect((yield* s.call("list_custom_reports", { book })).map((r) => r.name)).toEqual([
        "another",
      ]);
      expect((yield* s.fails("remove_widget", { book, id: widget.id }))._tag).toBe("NotFound");
    }),
  );
});

describe("crossover", () => {
  it.effect("projects the balance until its withdrawals cover the expenses", () =>
    Effect.gen(function* projectsTheBalanceUntilItsWithdrawals() {
      const { book, food, brokerage, tx } = yield* setup();

      for (const month of ["01", "02", "03"]) {
        yield* tx({ date: `2026-${month}-10`, amount: -10_000, category: present(food).id });
      }

      const report = yield* s.call("crossover_report", {
        book,
        start: "2026-01",
        end: "2026-03",
        accounts: [brokerage.id],
        expenseCategories: [present(food).id],
        safeWithdrawalRate: 0.12,
        expectedContribution: 100_000,
        estimatedReturn: 0,
      });

      expect(report.points.slice(0, 3).map((p) => [p.month, p.expenses, p.nestEgg])).toEqual([
        ["2026-01", 10_000, 500_000],
        ["2026-02", 10_000, 500_000],
        ["2026-03", 10_000, 500_000],
      ]);
      expect(report.lastKnownMonthlyIncome).toBe(5000);
      expect(
        report.crossoverMonth,
        "1% a month of 500,000 + 100,000 a month reaches 10,000 a month at 1,000,000.",
      ).toBe("2026-08");
      expect(report).toMatchObject({
        targetMonthlyIncome: 10_000,
        targetNestEgg: 1_000_000,
        historicalReturn: 0,
      });
    }),
  );
});

describe("formula", () => {
  it.effect("evaluates queries, balances and budget values", () =>
    Effect.gen(function* evaluatesQueriesBalancesAndBudgetValues() {
      const { book, food, tx } = yield* setup();
      yield* tx({ date: "2026-02-03", amount: -1250, category: present(food).id });
      yield* tx({ date: "2026-02-04", amount: -750, category: present(food).id });
      yield* s.call("set_budget", {
        book,
        month: "2026-02",
        category: present(food).id,
        amount: 5000,
      });

      const queries = {
        food: {
          conditions: [{ field: "category", op: "is", value: present(food).id }],
          timeFrame: { start: "2026-02", end: "2026-02", mode: "static" },
        },
      } satisfies BookInput<"evaluate_formula">["queries"];

      const run = (formula: string) => s.call("evaluate_formula", { book, formula, queries });
      expect(yield* run('=QUERY("food")')).toEqual({ result: -20, error: null });
      expect((yield* run('=QUERY_COUNT("food")')).result).toBe(2);
      expect((yield* run('=BALANCE_OF("Checking")')).result).toBe(980);
      expect((yield* run('=ROUND(QUERY("food") / 2, 0)')).result).toBe(-10);
      expect(
        (yield* run(`=BUDGET_QUERY("budgeted", "${present(food).id}", "2026-02", "2026-02")`))
          .result,
      ).toBe(50);
      expect(
        (yield* run(`=BUDGET_QUERY("balance_end", "${present(food).id}", "2026-02", "2026-02")`))
          .result,
      ).toBe(30);
      expect((yield* run('=QUERY_EXTRACT_TIMEFRAME_START("food")')).result).toBe("2026-02");
      expect((yield* run("=INTEGER_TO_AMOUNT(12345)")).result).toBe(123.45);
      expect((yield* run("=FORMATNUMBER(1234.5)")).result).toBe("1,234.50");
      expect(yield* run("1+1")).toEqual({ result: null, error: "Formula must start with =" });
      expect((yield* run("=1/0")).error).toBe("Formula error: DIV_BY_ZERO");
    }),
  );
});

describe("dashboard", () => {
  it.effect("starts with Today and places new widgets after the last one", () =>
    Effect.gen(function* startsWithTodayAndPlacesNew() {
      const { book } = yield* setup();
      const pages = yield* s.call("list_dashboard_pages", { book });
      expect(pages.map((p) => p.name)).toEqual(["Today"]);
      expect(present(pages[0]).widgets).toHaveLength(6);
      expect(present(pages[0]).widgets[0]).toMatchObject({
        type: "home-insight",
        x: 0,
        y: 0,
        width: 6,
      });
      expect((yield* s.call("list_dashboard_pages", { book })).length).toBe(1);

      const second = yield* s.call("create_dashboard_page", { book, name: "Trends" });

      const first = yield* s.call("add_widget", {
        book,
        pageId: second.id,
        type: "net-worth-card",
      });

      expect(first).toMatchObject({ x: 0, y: 0, width: 4, height: 2, availability: "available" });

      const next = yield* s.call("add_widget", {
        book,
        pageId: second.id,
        type: "cash-flow-card",
        width: 6,
      });

      expect(next).toMatchObject({ x: 4, y: 0 });

      const wrapped = yield* s.call("add_widget", {
        book,
        pageId: second.id,
        type: "spending-card",
      });

      expect(wrapped).toMatchObject({ x: 0, y: 2 });
      const tall = yield* s.call("create_dashboard_page", { book, name: "Tall" });
      yield* s.call("add_widget", {
        book,
        pageId: tall.id,
        type: "net-worth-card",
        width: 6,
        height: 3,
      });
      yield* s.call("add_widget", { book, pageId: tall.id, type: "summary-card" });
      expect(
        yield* s.call("add_widget", { book, pageId: tall.id, type: "cash-flow-card" }),
        "a wrapped widget starts below the tallest widget, not the last",
      ).toMatchObject({ x: 0, y: 3 });
      yield* s.call("delete_dashboard_page", { book, id: tall.id });

      const moved = yield* s.call("update_widget", {
        book,
        id: wrapped.id,
        x: 8,
        config: { ...present(wrapped.config), title: "Spent" },
      });

      expect(moved).toMatchObject({ x: 8, y: 2, config: { title: "Spent" } });
      yield* s.call("update_widgets", {
        book,
        widgets: [
          { id: first.id, y: 4 },
          { id: next.id, height: 3 },
        ],
      });

      const copied = yield* s.call("copy_widget", {
        book,
        id: moved.id,
        pageId: present(pages[0]).id,
      });

      expect(copied).toMatchObject({
        pageId: present(pages[0]).id,
        type: "spending-card",
        reportId: moved.reportId,
        config: moved.config,
      });

      yield* s.call("rename_dashboard_page", { book, id: second.id, name: "Later" });
      const reset = yield* s.call("reset_dashboard_page", { book, id: second.id });
      expect(reset).toMatchObject({ name: "Later" });
      expect(reset.widgets).toHaveLength(6);
      yield* s.call("delete_dashboard_page", { book, id: second.id });
      const error = yield* s.fails("delete_dashboard_page", { book, id: present(pages[0]).id });
      expect(error.message).toBe("Cannot delete the last dashboard page");
    }),
  );
});

describe("tags", () => {
  it.effect("renames a tag and rewrites it in notes (Actual's tags-rename tests)", () =>
    Effect.gen(function* renamesATagAndRewritesIt() {
      const { book, tx } = yield* setup();
      const tag = yield* s.call("create_tag", { book, tag: "Reimbursable" });

      const matching = yield* tx({
        date: "2026-01-01",
        amount: -1000,
        notes: "Lunch #Reimbursable",
      });

      const partial = yield* tx({
        date: "2026-01-01",
        amount: -1000,
        notes: "Dinner #ReimbursableLater",
      });

      const odd = yield* tx({
        date: "2026-01-01",
        amount: -1000,
        notes: "##Reimbursable #reimbursable #Reimbursable#Work",
      });

      expect(present((yield* s.call("list_tags", { book }))[0]).count).toBe(2);
      yield* s.call("update_tag", { book, id: tag.id, tag: "  ToBeReimbursed  " });
      expect((yield* s.call("list_tags", { book })).map((t) => t.tag)).toEqual(["ToBeReimbursed"]);

      const notes = Effect.fnUntraced(function* notes(id: string) {
        return (yield* s.call("get_transaction", { book, id })).notes;
      });

      expect(yield* notes(matching.id)).toBe("Lunch #ToBeReimbursed");
      expect(yield* notes(partial.id)).toBe("Dinner #ReimbursableLater");
      expect(yield* notes(odd.id)).toBe("##Reimbursable #reimbursable #ToBeReimbursed#Work");
      expect(yield* s.call("undo", { book })).toEqual({ done: true });
      expect(yield* notes(matching.id)).toBe("Lunch #Reimbursable");
    }),
  );

  it.effect("rejects invalid, taken and unknown names", () =>
    Effect.gen(function* rejectsInvalidTakenAndUnknownNames() {
      const { book } = yield* setup();
      const food = yield* s.call("create_tag", { book, tag: "Food" });
      yield* s.call("create_tag", { book, tag: "Groceries" });
      expect((yield* s.fails("update_tag", { book, id: food.id, tag: "two words" })).message).toBe(
        "Invalid tag name",
      );
      expect((yield* s.fails("update_tag", { book, id: food.id, tag: "Groceries" })).message).toBe(
        "A tag with that name already exists",
      );
      expect((yield* s.fails("update_tag", { book, id: "missing", tag: "Food" }))._tag).toBe(
        "NotFound",
      );
      const recolored = yield* s.call("create_tag", { book, tag: "Food", color: "#ff0000" });
      expect(recolored).toMatchObject({ id: food.id, color: "#ff0000" });
      yield* s.call("delete_tags", { book, ids: [food.id] });
      expect((yield* s.call("list_tags", { book })).map((t) => t.tag)).toEqual(["Groceries"]);
    }),
  );

  it.effect("discovers unique tags using exact hashtag boundaries", () =>
    Effect.gen(function* discoversUniqueTagsUsingExactHashtag() {
      const { book, tx } = yield* setup();
      const red = yield* s.call("create_tag", { book, tag: "red" });
      yield* tx({ date: "2026-01-01", amount: -100, notes: "#red#circle #red ##ignored" });
      yield* tx({ date: "2026-01-01", amount: -100, notes: "#circle #Red #$splurge" });
      const tags = yield* s.call("discover_tags", { book });
      expect(tags.map((t) => t.tag).toSorted()).toEqual(["$splurge", "Red", "circle", "red"]);
      expect(tags.find((t) => t.tag === "red")).toMatchObject({ id: red.id, count: 1 });
      expect(present(tags.find((t) => t.tag === "circle")).count).toBe(2);
    }),
  );
});
