import { beforeEach, describe, expect, it } from "@effect/vitest";
import type { AccountScope, SavedReportDefinition } from "@reeve/contract/catalog";
import { addMonths, currentMonth } from "@reeve/contract/rules";
import { Effect } from "effect";
import { inBook, present, scratch } from "./helpers.ts";
import type { Scratch } from "./helpers.ts";

const MONTH = currentMonth();

const COMMON = { version: 1, scope: { accounts: { mode: "all" } } } as const;

const THIS_MONTH = { start: MONTH, end: MONTH, mode: "static" } as const;

const PAYEE = { field: "payee_name", op: "is", value: "Grocer" } as const;

const SAVED: readonly SavedReportDefinition[] = [
  { ...COMMON, type: "net-worth", settings: { timeFrame: { ...THIS_MONTH, mode: "lastMonth" } } },
  { ...COMMON, type: "cash-flow", settings: { timeFrame: THIS_MONTH, conditions: [PAYEE] } },
  {
    ...COMMON,
    type: "spending",
    settings: { isLive: false, compare: MONTH, averageRange: { mode: "last-n-months", months: 6 } },
  },
  {
    ...COMMON,
    type: "summary",
    settings: { content: { type: "percentage", divisorConditions: [PAYEE] } },
  },
  { ...COMMON, type: "calendar", settings: {} },
  { ...COMMON, type: "crossover", settings: { safeWithdrawalRate: 0.03, incomeAccountIds: [] } },
  { ...COMMON, type: "budget-analysis", settings: { showHiddenCategories: true } },
  { ...COMMON, type: "sankey", settings: { mode: "spent", topNcategories: 5 } },
  { ...COMMON, type: "age-of-money", settings: { granularity: "weekly" } },
  { ...COMMON, type: "balance-forecast", settings: { granularity: "Daily" } },
  { ...COMMON, type: "formula", settings: { formula: '=BALANCE_OF("Checking")' } },
  { ...COMMON, type: "custom", settings: { groupBy: "Payee", dateRange: "All time" } },
  { ...COMMON, type: "monte-carlo", settings: { simulationCount: 100 } },
];

const only = (id: string): AccountScope => ({ mode: "selected", ids: [id] });

describe("run_saved_report", () => {
  let s: Scratch;
  let book: string;
  let checking: string;
  let savings: string;

  const call = inBook(
    () => s,
    () => book,
  );

  const refused = (input: { readonly report?: string; readonly widget?: string }) =>
    s
      .fails("run_saved_report", { book, ...input })
      .pipe(Effect.map(({ _tag, message }) => `${_tag}: ${message}`));

  const open = (name: string) =>
    call("create_account", { name, balance: 100_000, date: `${addMonths(MONTH, -2)}-01` });

  const spend = (account: string, amount: number, payee: string) =>
    call("create_transaction", { account, amount, payee, date: `${MONTH}-01` });

  beforeEach(() =>
    Effect.gen(function* setUp() {
      s = yield* scratch;
      book = (yield* s.call("create_book", { name: "Test" })).id;
      checking = (yield* open("Checking")).id;
      savings = (yield* open("Savings")).id;
      yield* spend(checking, -2000, "Grocer");
      yield* spend(savings, -3000, "Power");
    }),
  );

  const cashFlow = (accounts: AccountScope) =>
    call("create_saved_report", {
      name: "Flow",
      definition: {
        ...COMMON,
        type: "cash-flow",
        settings: { timeFrame: THIS_MONTH },
        scope: { accounts },
      },
    });

  const expensesOf = Effect.fnUntraced(function* expensesOf(input: {
    readonly report?: string;
    readonly widget?: string;
  }) {
    const ran = yield* call("run_saved_report", input);
    return ran.type === "cash-flow"
      ? { name: ran.name, scope: ran.scope, expenses: ran.result.totalExpenses }
      : ran.type;
  });

  const firstPage = Effect.suspend(() =>
    call("list_dashboard_pages").pipe(Effect.map(([page]) => present(page))),
  );

  it.effect.each(SAVED)("reads a saved $type report as its own operation does", (definition) =>
    Effect.gen(function* readsAsItsOperation() {
      const { id } = yield* call("create_saved_report", { name: "Mine", definition });
      const ran = yield* call("run_saved_report", { report: id });
      expect(ran).toMatchObject({
        type: definition.type,
        name: "Mine",
        settings: definition.settings,
      });
      expect(yield* s.run(ran.operation, { book, ...ran.input })).toEqual(ran.result);
    }),
  );

  it.effect("fills the settings a report leaves out as its page does", () =>
    Effect.gen(function* fillsSettings() {
      const { id } = yield* call("create_saved_report", {
        name: "Calendar",
        definition: { ...COMMON, type: "calendar", settings: {} },
      });
      expect((yield* call("run_saved_report", { report: id })).input).toEqual({
        start: addMonths(MONTH, -2),
        end: MONTH,
        mode: "sliding-window",
        conditions: [],
        conditionsOp: "and",
        scope: { mode: "all" },
      });
    }),
  );

  it.effect("keeps to the accounts a report or its widget covers", () =>
    Effect.gen(function* keepsToAccounts() {
      const { id: report } = yield* cashFlow(only(checking));
      expect(yield* expensesOf({ report })).toEqual({
        name: "Flow",
        scope: only(checking),
        expenses: -2000,
      });
      const { id: pageId } = yield* firstPage;
      const add = (title: string | null, accounts: "inherit" | AccountScope) =>
        call("add_widget", {
          pageId,
          type: "cash-flow-card",
          reportId: report,
          config: {
            version: 1,
            title,
            presentation: {},
            scope: {
              accounts:
                accounts === "inherit" ? { mode: "inherit" } : { mode: "fixed", value: accounts },
            },
          },
        });
      const inherits = yield* add("Copied", "inherit");
      const fixed = yield* add(null, only(savings));
      expect(yield* expensesOf({ widget: inherits.id })).toEqual({
        name: "Copied",
        scope: only(checking),
        expenses: -2000,
      });
      expect(yield* expensesOf({ widget: fixed.id })).toEqual({
        name: "Flow",
        scope: only(savings),
        expenses: -3000,
      });
    }),
  );

  it.effect(
    "names a widget without a title after its type, and a budget-wide one no accounts",
    () =>
      Effect.gen(function* namesAfterType() {
        const { id: pageId } = yield* firstPage;
        const { id: widget } = yield* call("add_widget", { pageId, type: "sankey-card" });
        expect(yield* call("run_saved_report", { widget })).toMatchObject({
          type: "sankey",
          name: "Sankey",
          scope: null,
        });
      }),
  );

  it.effect("forecasts a tracking budget only in a tracking book", () =>
    Effect.gen(function* forecastsTracking() {
      const { id: report } = yield* call("create_saved_report", {
        name: "Forecast",
        definition: {
          ...COMMON,
          type: "balance-forecast",
          settings: { source: "tracking-budget" },
        },
      });
      const sourceOf = call("run_saved_report", { report }).pipe(
        Effect.map((ran) => (ran.type === "balance-forecast" ? ran.result.source : ran.type)),
      );
      expect(yield* sourceOf).toBe("schedules");
      yield* call("update_book", { budgetType: "tracking" });
      expect(yield* sourceOf).toBe("tracking-budget");
    }),
  );

  it.effect("refuses what names no report", () =>
    Effect.gen(function* refusesOthers() {
      const { id: report } = yield* cashFlow({ mode: "all" });
      const { widgets } = yield* firstPage;
      const local = present(widgets.find(({ definition }) => definition === null));
      const needsOne =
        "InvalidRequest: Give a saved report's id or a widget's, and only one of them";
      expect(yield* refused({})).toBe(needsOne);
      expect(yield* refused({ report, widget: local.id })).toBe(needsOne);
      expect(yield* refused({ widget: local.id })).toBe(
        `InvalidRequest: A ${local.type} widget shows no report`,
      );
      expect(yield* refused({ report: "gone" })).toContain("NotFound");
      expect(yield* refused({ widget: report })).toContain("NotFound");
    }),
  );
});
