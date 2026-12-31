import { describe, expect, it } from "vitest";
import type { TemplateCategory, TemplateEnv } from "../src/templates/context.ts";
import {
  buildMonthlyOutflow,
  createScheduleList,
  runScheduleForecast,
  solveForecast,
} from "../src/templates/schedule.ts";
import type {
  ScheduledTransaction,
  ScheduleStore,
  StoredSchedule,
  TransactionQuery,
} from "../src/templates/schedule.ts";
import type { ScheduleTemplate } from "../src/templates/types.ts";
import { present } from "./helpers.ts";

const solveMonthlyContribution = (...given: Parameters<typeof solveForecast>) =>
  solveForecast(...given).contribution;

const outflowFrom = (month: number) =>
  Array.from({ length: 60 }, (_, i) => (month + i >= 2 ? 19_000 : 0));

const yearlyBillsOutflow = (startMonth: number) =>
  Array.from({ length: 60 }, (_, i) => {
    const monthOfYear = (startMonth + i) % 12;
    if (monthOfYear === 2) {
      return 120_000;
    }
    if (monthOfYear === 8) {
      return 60_000;
    }
    return 0;
  });

const minimumBalance = (start: number, contribution: number, outflow: readonly number[]) => {
  let running = start;
  let min = Infinity;
  for (const amount of outflow) {
    running += contribution - amount;
    min = Math.min(min, running);
  }
  return min;
};

const scheduleTemplate = (
  name: string,
  extra: Partial<ScheduleTemplate> = {},
): ScheduleTemplate => ({
  type: "schedule",
  name,
  priority: 0,
  directive: "template",
  ...extra,
});

const envOf = (
  schedules: ScheduleStore,
  options: { today?: string; isTracking?: boolean } = {},
): TemplateEnv => ({
  isTracking: options.isTracking ?? false,
  hideFraction: false,
  today: options.today ?? "2017-01-01",
  value: () => 0,
  carryover: () => false,
  categories: () => [],
  categoryAverage: () => 0,
  schedules,
});

describe("Ported from Actual's schedule-template.test.ts. Actual mocks its database and AQL; here a fake schedule store answers the same queries, filtering a list of transactions as the database would. Today is 2017-01-01 unless a test says otherwise, as Actual pins it.", () => {
  const defaultCategory: TemplateCategory = { id: "1", name: "Test Category", isIncome: false };
  interface RuleSpec {
    readonly start: string;
    readonly amount: number;
    readonly frequency: "monthly" | "yearly" | "weekly" | "daily";
    readonly interval?: number;
    readonly actions?: readonly unknown[];
  }

  const scheduleOf = (
    id: string,
    name: string,
    spec: RuleSpec,
    options: { completed?: boolean; nextDate?: string | null } = {},
  ): StoredSchedule => ({
    id,
    name,
    completed: options.completed ?? false,
    nextDate: options.nextDate ?? null,
    conditions: [
      {
        op: "is",
        field: "date",
        value: {
          start: spec.start,
          interval: spec.interval ?? 1,
          frequency: spec.frequency,
          patterns: [],
          skipWeekend: false,
          weekendSolveMode: "before",
          endMode: "never",
          endOccurrences: 1,
          endDate: "2099-01-01",
        },
      },
      { op: "is", field: "amount", value: spec.amount },
    ],
    actions: spec.actions ?? [],
  });

  interface MockTransaction {
    readonly amount: number;
    readonly date: string;
    readonly schedule?: string | null;
    readonly category?: string | null;
  }
  interface Store extends ScheduleStore {
    readonly queries: TransactionQuery[];
  }
  const storeOf = (
    find: (name: string | undefined) => StoredSchedule | undefined,
    transactions: readonly MockTransaction[] = [],
  ): Store => {
    const queries: TransactionQuery[] = [];
    const rows: ScheduledTransaction[] = transactions.map((row) => ({
      amount: row.amount,
      date: row.date,
      schedule: row.schedule ?? null,
      category: row.category === undefined ? defaultCategory.id : row.category,
    }));

    return {
      queries,
      active: () => [],
      find: (ref) => find(ref.name),
      transactions: (query) => {
        queries.push(query);
        return rows.filter(
          (row) =>
            (query.category === undefined || row.category === query.category) &&
            (query.schedules === undefined ||
              (row.schedule !== null && query.schedules.includes(row.schedule))) &&
            (query.unlinked !== true || row.schedule === null) &&
            (query.after === undefined || row.date > query.after) &&
            (query.from === undefined || row.date >= query.from) &&
            (query.before === undefined || row.date < query.before),
        );
      },
    };
  };

  const single = (
    spec: RuleSpec,
    options: { completed?: boolean; nextDate?: string | null } = {},
    transactions: readonly MockTransaction[] = [],
  ) => storeOf(() => scheduleOf("1", "Schedule", spec, options), transactions);

  const byName = (specs: Record<string, RuleSpec>) => {
    const names = Object.keys(specs);
    return storeOf((name) => {
      const index = names.indexOf(name ?? "");
      return index === -1
        ? undefined
        : scheduleOf(String(index + 1), present(name), present(specs[present(name)]));
    });
  };

  const readsRange = {
    posted: (query: TransactionQuery) => query.unlinked !== true && query.schedules === undefined,
    unlinked: (query: TransactionQuery) => query.unlinked === true,
    linked: (query: TransactionQuery) =>
      query.schedules !== undefined && query.category === undefined,
  };

  const rangeOf = (store: Store, kind: keyof typeof readsRange) => {
    const query = store.queries.find(readsRange[kind]);
    return { $gte: query?.from, $lt: query?.before };
  };

  describe("createScheduleList", () => {
    it("includes dateConditions on each returned entry", () => {
      const env = envOf(single({ start: "2024-08-01", amount: -10_000, frequency: "monthly" }));
      const { t } = createScheduleList(
        [scheduleTemplate("Test Schedule")],
        "2024-08-01",
        defaultCategory,
        env,
      );

      expect(
        present(t[0]).dateConditions,
        "The date range of the first query of a kind, as Actual's tests read it off AQL.",
      ).toBeDefined();
      expect(present(t[0]).dateConditions.value).toHaveProperty("frequency", "monthly");
    });
  });

  describe("buildMonthlyOutflow", () => {
    it("buckets each monthly schedule occurrence into its own month index", () => {
      const env = envOf(single({ start: "2024-01-15", amount: -10_000, frequency: "monthly" }));
      const { t } = createScheduleList(
        [scheduleTemplate("Rent")],
        "2024-01-01",
        defaultCategory,
        env,
      );
      const outflow = buildMonthlyOutflow(t, "2024-01-01", defaultCategory, env);
      expect(outflow).toHaveLength(60);
      expect(outflow[0]).toBe(10_000);
      expect(outflow[1]).toBe(10_000);
      expect(outflow[59]).toBe(10_000);
    });

    it("adds an unlinked future-dated transaction only to its own month", () => {
      const env = envOf(
        single({ start: "2024-01-15", amount: -10_000, frequency: "monthly" }, {}, [
          { amount: -5000, date: "2024-03-10" },
        ]),
      );

      const { t } = createScheduleList(
        [scheduleTemplate("Rent")],
        "2024-01-01",
        defaultCategory,
        env,
      );
      const outflow = buildMonthlyOutflow(t, "2024-01-01", defaultCategory, env);
      expect(outflow[0]).toBe(10_000);
      expect(outflow[2], "March: 10000 schedule + 5000 unlinked").toBe(15_000);
      expect(outflow[3]).toBe(10_000);
    });

    it("buckets a weekly schedule by its per-occurrence amount, not its monthly-aggregated target", () => {
      const env = envOf(single({ start: "2024-01-01", amount: -1000, frequency: "weekly" }));
      const { t } = createScheduleList(
        [scheduleTemplate("Weekly Bill")],
        "2024-01-01",
        defaultCategory,
        env,
      );

      expect(
        present(t[0]).target,
        "2024-01-01 is a Monday: 5 Mondays in January, 4 in February.",
      ).toBe(5000);
      expect(present(t[0]).perOccurrenceAmount).toBe(1000);
      const outflow = buildMonthlyOutflow(t, "2024-01-01", defaultCategory, env);
      expect(outflow[0]).toBe(5000);
      expect(outflow[1]).toBe(4000);
    });
  });

  const rent = (nextDate: string | null, transactions: readonly MockTransaction[] = []) =>
    single(
      { start: "2024-01-25", amount: -10_000, frequency: "monthly" },
      { nextDate },
      transactions,
    );

  describe("buildMonthlyOutflow relative to today", () => {
    const rentTemplate = scheduleTemplate("Rent");
    const outflowOf = (store: Store, month: string, today: string) => {
      const env = envOf(store, { today });
      const { t } = createScheduleList([rentTemplate], month, defaultCategory, env);
      return buildMonthlyOutflow(t, month, defaultCategory, env);
    };

    it("reads the stored next_date into storedNextDate", () => {
      const { t } = createScheduleList(
        [rentTemplate],
        "2024-11",
        defaultCategory,
        envOf(rent("2024-10-25")),
      );

      expect(
        present(t[0]).storedNextDate,
        "A monthly $100 rent due on the 25th, with the schedule's stored next date.",
      ).toBe("2024-10-25");
    });

    it("counts only future-dated unlinked transactions when re-running a past month", () => {
      const store = rent("2024-09-25");
      outflowOf(store, "2024-06", "2024-09-15");
      expect(rangeOf(store, "unlinked")).toEqual({ $gte: "2024-09-16", $lt: "2029-06-01" });
    });

    it("still counts unlinked spending already posted in the current month", () => {
      const store = rent("2024-09-25", [{ amount: -4000, date: "2024-09-05" }]);
      const result = runScheduleForecast(
        [rentTemplate],
        "2024-09",
        0,
        0,
        defaultCategory,
        envOf(store, { today: "2024-09-15" }),
      );

      expect(
        rangeOf(store, "posted"),
        "Sep 15, budgeting September: a $40 purchase on Sep 5 plus the $100 rent due Sep 25.",
      ).toEqual({ $gte: "2024-09-01", $lt: "2024-09-16" });
      expect(rangeOf(store, "unlinked")).toEqual({ $gte: "2024-09-16", $lt: "2029-09-01" });
      expect(result.toBudget).toBe(14_000);
    });

    it("does not double-count a hand-entered, unlinked payment of a bill already due this month", () => {
      const store = rent("2024-09-25", [{ amount: -10_000, date: "2024-09-25" }]);
      const result = runScheduleForecast(
        [rentTemplate],
        "2024-09",
        0,
        0,
        defaultCategory,
        envOf(store, { today: "2024-09-26" }),
      );
      expect(result.toBudget).toBe(10_000);
    });

    it("does not double-count a linked payment made before its due date this month", () => {
      const store = rent("2024-09-25", [{ amount: -10_000, date: "2024-09-20", schedule: "1" }]);
      expect(outflowOf(store, "2024-09", "2024-09-21")[0]).toBe(10_000);
    });

    it("attributes a late linked payment to last month's occurrence, not this month's", () => {
      const store = rent("2024-09-25", [{ amount: -10_000, date: "2024-09-02", schedule: "1" }]);
      expect(outflowOf(store, "2024-09", "2024-09-15")[0]).toBe(20_000);
    });

    it.each([
      ["rent posted unlinked", [-10_000], 10_000],
      ["rent plus a $40 unlinked extra", [-10_000, -4000], 14_000],
      ["rent that came in at $105", [-10_500], 10_500],
      ["rent that came in at $95", [-9500], 10_000],
    ])(
      "re-running a past month counts the larger of scheduled and actual spending: %s",
      (_label, amounts, expected) => {
        const store = rent(
          "2024-09-25",
          amounts.map((amount) => ({ amount, date: "2024-06-25" })),
        );
        const outflow = outflowOf(store, "2024-06", "2024-09-15");
        expect(rangeOf(store, "posted")).toEqual({ $gte: "2024-06-01", $lt: "2024-07-01" });
        expect(outflow[0]).toBe(expected);
        expect(outflow[1]).toBe(10_000);
      },
    );

    it("starts the unlinked-transaction window at the budget month when budgeting ahead", () => {
      const store = rent("2024-11-25");
      outflowOf(store, "2024-11", "2024-10-20");
      expect(rangeOf(store, "unlinked")).toEqual({ $gte: "2024-11-01", $lt: "2029-11-01" });
    });

    it("counts an unpaid occurrence due before the budget month against month 0", () => {
      const outflow = outflowOf(rent("2024-10-25"), "2024-11", "2024-10-20");
      expect(outflow[0]).toBe(20_000);
      expect(outflow[1]).toBe(10_000);
    });

    it("settles a pending occurrence with a linked payment made before its due date", () => {
      const store = rent("2024-10-25", [{ amount: -10_000, date: "2024-10-20", schedule: "1" }]);
      const outflow = outflowOf(store, "2024-11", "2024-10-21");
      expect(rangeOf(store, "linked")).toEqual({ $gte: "2022-10-01", $lt: "2024-11-01" });
      expect(outflow[0]).toBe(10_000);
    });

    it("does not settle a pending occurrence with an unlinked payment", () => {
      const store = rent("2024-10-25", [{ amount: -10_000, date: "2024-10-20" }]);
      expect(outflowOf(store, "2024-11", "2024-10-21")[0]).toBe(20_000);
    });

    it("does not settle a pending occurrence with a late payment of last month's", () => {
      const store = rent("2024-10-25", [{ amount: -10_000, date: "2024-10-03", schedule: "1" }]);
      expect(outflowOf(store, "2024-11", "2024-10-20")[0]).toBe(20_000);
    });
    it("adds nothing extra once the prior occurrence has posted", () => {
      expect(outflowOf(rent("2024-11-25"), "2024-11", "2024-10-26")[0]).toBe(10_000);
    });
    it("ignores occurrences missed before the real current month", () => {
      expect(outflowOf(rent("2024-06-25"), "2024-11", "2024-10-20")[0]).toBe(20_000);
    });
    it("does not settle a pending quarterly occurrence with a late payment of the previous quarter's", () => {
      const store = single(
        { start: "2024-01-28", amount: -30_000, frequency: "monthly", interval: 3 },
        { nextDate: "2024-04-28" },
        [{ amount: -30_000, date: "2024-03-12", schedule: "1" }],
      );
      expect(outflowOf(store, "2024-07", "2024-04-20")[0]).toBe(60_000);
    });

    it("settles a pending occurrence only once when it was paid in parts", () => {
      const store = single(
        { start: "2024-09-28", amount: -10_000, frequency: "weekly", interval: 2 },
        { nextDate: "2024-10-12" },
        [
          { amount: -5000, date: "2024-10-09", schedule: "1" },
          { amount: -5000, date: "2024-10-10", schedule: "1" },
        ],
      );
      expect(outflowOf(store, "2024-11", "2024-10-10")[0], "Oct 26 pending + Nov 9 + Nov 23").toBe(
        30_000,
      );
    });

    it("budgets November in full when October rent is still unpaid", () => {
      const result = runScheduleForecast(
        [rentTemplate],
        "2024-11",
        10_000,
        0,
        defaultCategory,
        envOf(rent("2024-10-25"), { today: "2024-10-20" }),
      );
      expect(result.toBudget).toBe(10_000);
    });
  });

  describe("runScheduleForecast", () => {
    it("contributes the exact monthly amount for a single monthly schedule", () => {
      const env = envOf(single({ start: "2024-01-15", amount: -10_000, frequency: "monthly" }));
      expect(
        runScheduleForecast([scheduleTemplate("Rent")], "2024-01-01", 0, 0, defaultCategory, env)
          .toBudget,
      ).toBe(10_000);
    });

    it("never projects a negative month-end balance across two schedules sharing a category", () => {
      const lines = [scheduleTemplate("Monthly"), scheduleTemplate("Yearly")];
      const env = envOf(
        byName({
          Monthly: { start: "2024-01-15", amount: -10_000, frequency: "monthly" },
          Yearly: { start: "2024-12-15", amount: -60_000, frequency: "yearly" },
        }),
      );
      const result = runScheduleForecast(lines, "2024-01-01", 0, 0, defaultCategory, env);
      const { t } = createScheduleList(lines, "2024-01-01", defaultCategory, env);
      const outflow = buildMonthlyOutflow(t, "2024-01-01", defaultCategory, env);
      expect(minimumBalance(0, result.toBudget, outflow)).toBeGreaterThanOrEqual(0);
      expect(
        minimumBalance(0, result.toBudget - 1, outflow),
        "And it is the least such contribution: one cent less goes negative somewhere.",
      ).toBeLessThan(0);
    });

    it("covers a same-month-due schedule in full immediately rather than smoothing it away", () => {
      const env = envOf(single({ start: "2024-01-15", amount: -60_000, frequency: "yearly" }));
      expect(
        runScheduleForecast([scheduleTemplate("DueNow")], "2024-01-01", 0, 0, defaultCategory, env)
          .toBudget,
      ).toBe(60_000);
    });

    it("budgets full-flag schedules on top of, and separate from, the forecast", () => {
      const lines = [scheduleTemplate("Full", { full: true }), scheduleTemplate("Smooth")];
      const env = envOf(
        byName({
          Full: { start: "2024-12-15", amount: -60_000, frequency: "yearly" },
          Smooth: { start: "2024-01-15", amount: -10_000, frequency: "monthly" },
        }),
      );
      const result = runScheduleForecast(lines, "2024-01-01", 0, 0, defaultCategory, env);
      expect(result.toBudget).toBe(10_000);
      expect(result.perScheduleMonthly.get(present(lines[1]))).toBe(10_000);
    });

    it("does not fund a full-flag bill due this month twice", () => {
      const lines = [scheduleTemplate("Full", { full: true }), scheduleTemplate("Smooth")];
      const env = envOf(
        byName({
          Full: { start: "2024-01-20", amount: -60_000, frequency: "yearly" },
          Smooth: { start: "2024-01-15", amount: -10_000, frequency: "monthly" },
        }),
      );
      expect(runScheduleForecast(lines, "2024-01-01", 0, 0, defaultCategory, env).toBudget).toBe(
        70_000,
      );
    });

    it("splits perScheduleMonthly by monthly-equivalent contribution, not raw target, for a monthly + yearly mix", () => {
      const lines = [scheduleTemplate("Monthly"), scheduleTemplate("Yearly")];
      const env = envOf(
        byName({
          Monthly: { start: "2024-01-15", amount: -10_000, frequency: "monthly" },
          Yearly: { start: "2024-12-15", amount: -60_000, frequency: "yearly" },
        }),
      );
      const result = runScheduleForecast(lines, "2024-01-01", 0, 0, defaultCategory, env);
      const monthlyShare = present(result.perScheduleMonthly.get(present(lines[0])));
      const yearlyShare = present(result.perScheduleMonthly.get(present(lines[1])));
      expect(monthlyShare / yearlyShare).toBeCloseTo(2, 1);
      expect(monthlyShare + yearlyShare).toBeGreaterThanOrEqual(result.toBudget - 1);
      expect(monthlyShare + yearlyShare).toBeLessThanOrEqual(result.toBudget + 1);
    });

    it("never produces a non-finite perScheduleMonthly share when smooth schedules in one category offset to a zero net weight", () => {
      const lines = [scheduleTemplate("Expense"), scheduleTemplate("Refund")];
      const env = envOf(
        byName({
          Expense: { start: "2024-01-15", amount: -10_000, frequency: "monthly" },
          Refund: { start: "2024-01-15", amount: 120_000, frequency: "yearly" },
        }),
      );
      const result = runScheduleForecast(lines, "2024-01-01", 0, 0, defaultCategory, env);
      expect(result.perScheduleMonthly.size).toBe(2);
      for (const share of result.perScheduleMonthly.values()) {
        expect(Number.isFinite(share)).toBe(true);
      }
    });

    it("never underfunds two annual schedules with different due dates, sharing a category (regression: actualbudget/actual#6513)", () => {
      const lines = [scheduleTemplate("Bill A"), scheduleTemplate("Bill B")];
      const env = envOf(
        byName({
          "Bill A": { start: "2025-02-15", amount: -10_000, frequency: "yearly" },
          "Bill B": { start: "2025-03-15", amount: -9000, frequency: "yearly" },
        }),
      );
      const result = runScheduleForecast(lines, "2025-01-01", 8000, 0, defaultCategory, env);
      const { t } = createScheduleList(lines, "2025-01-01", defaultCategory, env);
      const outflow = buildMonthlyOutflow(t, "2025-01-01", defaultCategory, env);
      expect(minimumBalance(8000, result.toBudget, outflow)).toBeGreaterThanOrEqual(0);
    });
  });

  describe("runScheduleForecast budgeting rules", () => {
    const bill = scheduleTemplate("Bill");
    const forecast = (
      spec: RuleSpec,
      month: string,
      balance: number,
      options: { completed?: boolean; isTracking?: boolean; line?: ScheduleTemplate } = {},
    ) =>
      runScheduleForecast(
        [options.line ?? bill],
        month,
        balance,
        0,
        defaultCategory,
        envOf(single(spec, { completed: options.completed ?? false }), {
          isTracking: options.isTracking ?? false,
        }),
      ).toBudget;

    it("applies a percent adjustment to the schedule amount", () => {
      expect(
        forecast({ start: "2024-08-15", amount: -10_000, frequency: "monthly" }, "2024-08-01", 0, {
          line: scheduleTemplate("Bill", { adjustment: 10, adjustmentType: "percent" }),
        }),
      ).toBe(11_000);
    });

    it("applies a fixed adjustment to the schedule amount", () => {
      expect(
        forecast({ start: "2024-08-15", amount: -10_000, frequency: "monthly" }, "2024-08-01", 0, {
          line: scheduleTemplate("Bill", { adjustment: 5, adjustmentType: "fixed" }),
        }),
      ).toBe(10_500);
    });

    it("budgets nothing for a completed schedule with no payments", () => {
      expect(
        forecast({ start: "2024-08-15", amount: -10_000, frequency: "monthly" }, "2024-08-01", 0, {
          completed: true,
        }),
      ).toBe(0);
    });

    it("keeps meeting the deadline for a schedule repeating every 360 days", () => {
      expect(
        forecast(
          { start: "2026-05-15", amount: -50_000, frequency: "daily", interval: 360 },
          "2026-02-01",
          10_000,
        ),
      ).toBe(10_000);
    });

    it("budgets nothing while the category holds more than its bills need", () => {
      expect(
        forecast(
          { start: "2024-03-15", amount: -120_000, frequency: "yearly" },
          "2024-01-01",
          500_000,
        ),
      ).toBe(0);
    });

    it("never takes money back out of the category", () => {
      expect(
        forecast(
          { start: "2024-03-15", amount: -120_000, frequency: "yearly" },
          "2024-01-01",
          10_000_000,
        ),
      ).toBe(0);
    });

    describe("in a tracking budget", () => {
      it("budgets nothing ahead for a bill due in a later month", () => {
        expect(
          forecast({ start: "2024-12-15", amount: -12_000, frequency: "yearly" }, "2024-01-01", 0, {
            isTracking: true,
          }),
        ).toBe(0);
      });

      it("budgets a bill in full in the month it is due", () => {
        expect(
          forecast({ start: "2024-12-15", amount: -12_000, frequency: "yearly" }, "2024-12-01", 0, {
            isTracking: true,
          }),
        ).toBe(12_000);
      });
    });
  });

  describe("runScheduleForecast with a month-shaped month", () => {
    it("folds a weekly schedule and an unlinked transaction into the forecast", () => {
      const lines = [scheduleTemplate("Weekly Bill")];
      const env = envOf(
        single({ start: "2024-01-01", amount: -1000, frequency: "weekly" }, {}, [
          { amount: -500, date: "2024-01-20" },
        ]),
      );
      const result = runScheduleForecast(lines, "2024-01", 0, 0, defaultCategory, env);
      const { t } = createScheduleList(lines, "2024-01", defaultCategory, env);
      const outflow = buildMonthlyOutflow(t, "2024-01", defaultCategory, env);
      expect(outflow[0], "5 Mondays in January 2024 x $10 + the $5 unlinked transaction.").toBe(
        5000 + 500,
      );
      expect(minimumBalance(0, result.toBudget, outflow)).toBeGreaterThanOrEqual(0);
    });
  });

  describe("solveMonthlyContribution", () => {
    it("finds the minimal whole-cent contribution for a single one-time bill", () => {
      const outflow = Array.from({ length: 60 }, (_, i) => (i === 30 ? 60_000 : 0));
      const candidate = solveMonthlyContribution(0, outflow, 0);
      expect(candidate * 31).toBeGreaterThanOrEqual(60_000);
      expect((candidate - 1) * 31).toBeLessThan(60_000);
    });

    it("picks the month with the larger cumulative threshold, not the one with the larger raw balance", () => {
      const outflow = Array.from({ length: 60 }, () => 0);
      outflow[0] = 100;
      outflow[59] = 8940 - 100;
      const candidate = solveMonthlyContribution(0, outflow, 0);
      expect(candidate).toBe(149);
      expect(minimumBalance(0, candidate, outflow)).toBeGreaterThanOrEqual(0);
    });

    it("budgets the steady rate once a category holds exactly what its bills need", () => {
      expect(
        solveMonthlyContribution(75_000, yearlyBillsOutflow(0), 15_000),
        "$1,200 due each March and $600 each September, starting in January.",
      ).toBe(15_000);
    });
    it("budgets nothing while the category holds more than its bills need", () => {
      expect(solveMonthlyContribution(500_000, yearlyBillsOutflow(0), 15_000)).toBe(0);
    });
    it("covers only what a small surplus does not", () => {
      expect(solveMonthlyContribution(80_000, yearlyBillsOutflow(0), 15_000)).toBe(10_000);
    });
    it("never asks for less than nothing", () => {
      expect(solveMonthlyContribution(10_000_000, yearlyBillsOutflow(0), 15_000)).toBe(0);
    });
    it("uses up a surplus, then settles at the steady rate without going negative", () => {
      let balance = 500_000;
      const contributions: number[] = [];
      for (let month = 0; month < 72; month += 1) {
        const outflow = yearlyBillsOutflow(month);
        const contribution = solveMonthlyContribution(balance, outflow, 15_000);
        contributions.push(contribution);
        balance += contribution - present(outflow[0]);
        expect(balance).toBeGreaterThanOrEqual(0);
      }
      const firstPaid = contributions.findIndex((amount) => amount > 0);
      expect(firstPaid).toBeGreaterThan(24);
      expect(contributions.slice(0, firstPaid).every((amount) => amount === 0)).toBe(true);
      expect(contributions.slice(firstPaid + 1).every((amount) => amount === 15_000)).toBe(true);
    });
    it("catches up faster than the steady rate when the category is short", () => {
      expect(solveMonthlyContribution(0, yearlyBillsOutflow(0), 15_000)).toBe(40_000);
    });
    it("spreads the catch-up evenly up to the first bill when bills start a few months out", () => {
      let balance = 0;
      const contributions: number[] = [];
      for (let month = 0; month < 6; month += 1) {
        const outflow = outflowFrom(month);
        const contribution = solveMonthlyContribution(balance, outflow, 19_000);
        contributions.push(contribution);
        balance += contribution - present(outflow[0]);
        expect(balance).toBeGreaterThanOrEqual(0);
      }
      expect(contributions).toEqual([6334, 6333, 6333, 19_000, 19_000, 19_000]);
    });
  });

  describe("runScheduleForecast on reviewer budgets", () => {
    it("saves up evenly for monthly bills that start a few months out", () => {
      const env = envOf(
        byName({
          "Bill A": { start: "2026-10-22", amount: -10_000, frequency: "monthly" },
          "Bill B": { start: "2026-10-22", amount: -9000, frequency: "monthly" },
        }),
      );

      expect(
        runScheduleForecast(
          [scheduleTemplate("Bill A"), scheduleTemplate("Bill B")],
          "2026-08",
          0,
          0,
          defaultCategory,
          env,
        ).toBudget,
      ).toBe(6334);
    });

    it("gives the catch-up to the schedules that are behind, not a monthly bill that is on pace", () => {
      const lines = [
        scheduleTemplate("Monthly"),
        scheduleTemplate("Yearly 1"),
        scheduleTemplate("Yearly 2"),
      ];

      const env = envOf(
        byName({
          Monthly: { start: "2026-10-01", amount: -100_000, frequency: "monthly" },
          "Yearly 1": { start: "2027-02-01", amount: -500_000, frequency: "yearly" },
          "Yearly 2": { start: "2027-04-01", amount: -500_000, frequency: "yearly" },
        }),
      );
      const result = runScheduleForecast(lines, "2026-10", 0, 0, defaultCategory, env);
      expect(result.toBudget).toBe(242_858);
      expect(result.perScheduleMonthly.get(present(lines[0]))).toBe(100_000);
      expect(result.perScheduleMonthly.get(present(lines[1]))).toBe(71_429);
      expect(result.perScheduleMonthly.get(present(lines[2]))).toBe(71_429);
    });
  });

  describe("runScheduleForecast with split rules", () => {
    it("should only budget the splits explicitly assigned to the category", () => {
      const env = envOf(
        single({
          start: "2024-08-01",
          amount: -10_000,
          frequency: "monthly",
          actions: [
            {
              op: "set-split-amount",
              value: -3000,
              options: { method: "fixed-amount", splitIndex: 1 },
            },
            { op: "set", field: "category", value: defaultCategory.id, options: { splitIndex: 1 } },
            {
              op: "set-split-amount",
              value: null,
              options: { method: "remainder", splitIndex: 2 },
            },
            { op: "set", field: "payee", value: "other-payee", options: { splitIndex: 2 } },
          ],
        }),
      );

      expect(
        runScheduleForecast(
          [scheduleTemplate("Test Schedule")],
          "2024-08-01",
          0,
          0,
          defaultCategory,
          env,
        ).toBudget,
      ).toBe(3000);
    });

    it("reads reeve's own split action shape", () => {
      const env = envOf(
        single({
          start: "2024-08-01",
          amount: -10_000,
          frequency: "monthly",
          actions: [
            { op: "set-split-amount", splitIndex: 1, method: "fixed-percent", value: 25 },
            { op: "set", field: "category", value: defaultCategory.id, splitIndex: 1 },
            { op: "set-split-amount", splitIndex: 2, method: "remainder" },
          ],
        }),
      );

      expect(
        runScheduleForecast(
          [scheduleTemplate("Test Schedule")],
          "2024-08-01",
          0,
          0,
          defaultCategory,
          env,
        ).toBudget,
      ).toBe(2500);
    });
  });
});
