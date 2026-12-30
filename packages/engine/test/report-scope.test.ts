import { Effect } from "effect";
import type { Widget } from "@reeve/contract/catalog";
import { beforeEach, describe, expect, it } from "@effect/vitest";
import { scratch, present } from "./helpers.ts";
import type { BookInput, LooseInput, RuleCondition, Scratch } from "./helpers.ts";

let s: Scratch;

beforeEach(() =>
  Effect.gen(function* setUp() {
    s = yield* scratch;
  }),
);

const setup = Effect.fnUntraced(function* setup(name: BookInput<"create_book">["name"] = "Scope") {
  const book = (yield* s.call("create_book", { name })).id;
  const groups = yield* s.call("list_categories", { book });

  const category = (label: string) =>
    groups.flatMap((g) => g.categories).find((c) => c.name === label);

  const food = category("Food");
  const bills = category("Bills");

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

  const tx = (
    input: Omit<BookInput<"create_transaction">, "account"> & { readonly account?: string },
  ) => s.call("create_transaction", { book, account: checking.id, ...input });

  yield* tx({ date: "2026-02-10", amount: -20_000, payee: "Grocer", category: present(food).id });
  yield* tx({ date: "2026-02-12", amount: -30_000, account: card.id, category: present(food).id });
  yield* tx({ date: "2026-02-15", amount: -5000, payee: "Power", category: present(bills).id });
  yield* tx({ date: "2026-02-20", amount: -10_000, transferAccount: card.id });
  const payees = yield* s.call("list_payees", { book });
  const grocer = present(payees.find((p) => p.name === "Grocer")).id;

  return { book, food, bills, checking, card, brokerage, grocer };
});

const february = { start: "2026-02", end: "2026-02", mode: "static" } as const;

const only = (...ids: string[]) => ({ mode: "selected", ids }) as const;

describe("account scope on reports", () => {
  it.effect("narrows an or group of conditions instead of joining it", () =>
    Effect.gen(function* narrowsAnOrGroupOfConditions() {
      const { book, card, checking, grocer } = yield* setup();

      const conditions: RuleCondition[] = [
        { field: "account", op: "is", value: card.id },
        { field: "payee", op: "is", value: grocer },
      ];

      const total = Effect.fnUntraced(function* total(
        scope?: NonNullable<BookInput<"summary_report">["scope"]>,
      ) {
        const input = { book, ...february, conditions, conditionsOp: "or" } as const;

        return (yield* s.call("summary_report", scope === undefined ? input : { ...input, scope }))
          .total;
      });

      expect(
        yield* total(),
        "The card's purchase and its payment from Checking, then Grocer's line on Checking.",
      ).toBe(-30_000 + 10_000 - 20_000);
      expect(yield* total(only(checking.id)), "only Grocer's line is on Checking").toBe(-20_000);
      expect(yield* total({ mode: "offbudget" }), "nothing off budget matches").toBe(0);
    }),
  );

  it.effect("keeps each report to the accounts in scope", () =>
    Effect.gen(function* keepsEachReportToTheAccounts() {
      const { book, checking, card, brokerage } = yield* setup();

      const worth = yield* s.call("net_worth_report", {
        book,
        ...february,
        scope: { mode: "budgeted" },
      });

      expect(worth.netWorth, "Checking: 1,000 - 200 - 50 - 100; the card: -300 + 100.").toBe(
        65_000 - 20_000,
      );
      expect(worth.accounts.map((a) => a.id)).toEqual([checking.id, card.id]);

      const off = yield* s.call("net_worth_report", {
        book,
        ...february,
        scope: { mode: "offbudget" },
      });

      expect(off.netWorth).toBe(500_000);
      expect(off.accounts.map((a) => a.id)).toEqual([brokerage.id]);

      const flow = yield* s.call("cash_flow_report", {
        book,
        ...february,
        scope: only(checking.id),
      });

      expect(flow.totalExpenses).toBe(-25_000);
      expect(flow.totalTransfers).toBe(-10_000);
      expect(
        (yield* s.call("cash_flow_report", { book, ...february, scope: { mode: "offbudget" } }))
          .totalExpenses,
        "cash flow covers budget accounts, so an off-budget scope leaves nothing",
      ).toBe(0);

      const days = yield* s.call("calendar_report", { book, ...february, scope: only(card.id) });

      const expenses = days.months.flatMap((m) =>
        m.days.flatMap((d) => (d.expense === undefined ? [] : [d.expense])),
      );

      expect(expenses.reduce((a: number, b: number) => a + b, 0)).toBe(30_000);
    }),
  );

  it.effect("reconciles a scoped spending figure with the transactions behind it", () =>
    Effect.gen(function* reconcilesAScopedSpendingFigureWith() {
      const { book, food, checking } = yield* setup();
      const scope = only(checking.id);
      const spending = yield* s.call("spending_report", { book, compare: "2026-02", scope });
      const figure = present(spending.categories.find((c) => c.id === present(food).id)).compare;
      expect(figure, "the card's 300.00 of Food is outside Checking").toBe(-20_000);

      const behind = yield* s.call("spending_transactions", {
        book,
        category: present(food).id,
        month: "2026-02",
        scope,
      });

      expect(behind.total).toBe(figure);
      expect(behind.rows.map((r) => r.row.accountId)).toEqual([checking.id]);
    }),
  );

  it.effect("shows nothing, never everything, when the scope's accounts are gone", () =>
    Effect.gen(function* showsNothingNeverEverythingWhenThe() {
      const { book } = yield* setup();
      const gone = only("no-such-account");
      expect((yield* s.call("summary_report", { book, ...february, scope: gone })).total).toBe(0);
      const worth = yield* s.call("net_worth_report", { book, ...february, scope: gone });
      expect(worth).toMatchObject({ netWorth: 0, accounts: [] });
      const forecast = yield* s.call("balance_forecast_report", { book, scope: gone });
      expect(forecast.chartData).toEqual([]);
    }),
  );

  it.effect("treats a scope as account conditions in age of money and the balance forecast", () =>
    Effect.gen(function* treatsAScopeAsAccountConditions() {
      const { book, checking, brokerage } = yield* setup();

      const byScope = yield* s.call("age_of_money_report", {
        book,
        ...february,
        scope: only(checking.id),
      });

      const byCondition = yield* s.call("age_of_money_report", {
        book,
        ...february,
        conditions: [{ field: "account", op: "is", value: checking.id }],
      });

      expect(byScope, "the payment to the card leaves Checking in both").toEqual(byCondition);

      const scoped = yield* s.call("balance_forecast_report", {
        book,
        scope: { mode: "offbudget" },
      });

      const picked = yield* s.call("balance_forecast_report", { book, accounts: [brokerage.id] });
      expect(scoped.lines).toEqual(picked.lines);

      const narrowed = yield* s.call("balance_forecast_report", {
        book,
        accounts: [brokerage.id],
        scope: only(checking.id),
      });

      expect(narrowed.chartData, "a scope narrows the chosen accounts, never widens them").toEqual(
        [],
      );
      expect(
        (yield* s.fails("balance_forecast_report", {
          book,
          source: "tracking-budget",
          scope: { mode: "budgeted" },
        }))._tag,
      ).toBe("InvalidRequest");
    }),
  );

  it.effect("runs a saved custom report in its own scope unless the caller gives one", () =>
    Effect.gen(function* runsASavedCustomReportIn() {
      const { book, checking } = yield* setup();

      const settings = {
        dateRange: "All time",
        startDate: "2026-02-01",
        endDate: "2026-02-28",
        isDateStatic: true,
        balanceType: "Payment",
      } as const;

      const saved = yield* s.call("create_saved_report", {
        book,
        name: "Checking spending",
        definition: {
          version: 1,
          type: "custom",
          settings,
          scope: { accounts: only(checking.id) },
        },
      });

      expect((yield* s.call("run_custom_report", { book, id: saved.id })).totalDebts).toBe(-35_000);
      expect(
        (yield* s.call("run_custom_report", { book, id: saved.id, scope: { mode: "all" } }))
          .totalDebts,
      ).toBe(-65_000);
      expect(
        (yield* s.fails("run_custom_report", {
          book,
          balanceType: "Budgeted",
          scope: { mode: "budgeted" },
        }))._tag,
      ).toBe("InvalidRequest");
      expect(
        (yield* s.fails("create_saved_report", {
          book,
          name: "Scoped crossover",
          definition: {
            version: 1,
            type: "crossover",
            settings: {},
            scope: { accounts: { mode: "budgeted" } },
          },
        }))._tag,
        "crossover has no account scope to follow",
      ).toBe("InvalidRequest");
    }),
  );
});

type WidgetConfig = NonNullable<BookInput<"add_page_widget">["config"]>;

type AccountsScope = NonNullable<WidgetConfig["scope"]>["accounts"];

const FOLLOWS_THE_PAGE: AccountsScope = { mode: "inherit" };

const config = (scope: AccountsScope = FOLLOWS_THE_PAGE): WidgetConfig => ({
  version: 1,
  title: null,
  presentation: {},
  scope: { accounts: scope },
});

const netWorth = Effect.fnUntraced(function* netWorth(
  book: string,
  name: BookInput<"create_saved_report">["name"] = "Worth",
) {
  return yield* s.call("create_saved_report", {
    book,
    name,
    definition: {
      version: 1,
      type: "net-worth",
      settings: {},
      scope: { accounts: { mode: "all" } },
    },
  });
});

const embed = (
  book: string,
  reportId: string,
  host: "payees" | "transactions" = "transactions",
  scope?: AccountsScope,
) =>
  s.call("add_page_widget", {
    book,
    host,
    type: "net-worth-card",
    reportId,
    config: config(scope),
  });

const stack = Effect.fnUntraced(function* stack(
  book: string,
  host: "payees" | "transactions" = "transactions",
) {
  return (yield* s.call("list_page_widgets", { book, host })).widgets;
});

describe("page widgets", () => {
  it.effect("reads an absent arrangement as empty without writing", () =>
    Effect.gen(function* readsAnAbsentArrangementAsEmpty() {
      const { book } = yield* setup();
      expect(yield* stack(book)).toEqual([]);
      expect(yield* stack(book, "payees")).toEqual([]);
      expect((yield* s.fails("list_page_widgets", { book, host: "rules" }))._tag).toBe(
        "InvalidRequest",
      );
      yield* s.call("undo", { book });
      expect(
        (yield* s.call("list_accounts", { book })).some((a) => a.name === "Brokerage"),
        "the read wrote no undo step, so undo took back the last transaction write instead",
      ).toBe(true);
    }),
  );

  it.effect("keeps one stack per page and book, apart from the dashboards", () =>
    Effect.gen(function* keepsOneStackPerPageAnd() {
      const { book, checking } = yield* setup();
      const other = (yield* s.call("create_book", { name: "Other" })).id;
      const worth = yield* netWorth(book);
      const first = yield* embed(book, worth.id);

      const fixed = yield* embed(book, worth.id, "transactions", {
        mode: "fixed",
        value: only(checking.id),
      });

      yield* embed(book, worth.id, "payees");
      expect(first).toMatchObject({ availability: "available", x: 0, y: 0, width: 12, height: 1 });
      expect(fixed).toMatchObject({
        availability: "available",
        y: 1,
        config: { scope: { accounts: { mode: "fixed", value: only(checking.id) } } },
      });
      expect((yield* stack(book)).map((w) => w.id)).toEqual([first.id, fixed.id]);
      expect(yield* stack(book, "payees")).toHaveLength(1);
      expect(yield* stack(other)).toEqual([]);
      const pages = yield* s.call("list_dashboard_pages", { book });
      expect(pages.flatMap((p) => p.widgets).some((w) => w.id === first.id)).toBe(false);
      expect(
        (yield* s.fails("rename_dashboard_page", { book, id: first.pageId, name: "X" }))._tag,
      ).toBe("InvalidRequest");
    }),
  );

  it.effect("takes only reports that follow accounts, three at most", () =>
    Effect.gen(function* takesOnlyReportsThatFollowAccounts() {
      const { book } = yield* setup();
      const worth = yield* netWorth(book);

      const names = Effect.fnUntraced(function* names() {
        return (yield* s.call("list_saved_reports", { book })).map((r) => r.name);
      });

      const before = yield* names();

      const refused = Effect.fnUntraced(function* refused(input: LooseInput) {
        return (yield* s.fails("add_page_widget", { book, host: "transactions", ...input }))._tag;
      });

      expect(yield* refused({ type: "budget-analysis-card", report: {} })).toBe("InvalidRequest");
      expect(yield* refused({ type: "crossover-card", report: {} })).toBe("InvalidRequest");
      expect(yield* refused({ type: "home-insight", config: { ...config(), settings: {} } })).toBe(
        "InvalidRequest",
      );
      expect(
        yield* refused({
          type: "custom-report",
          report: { settings: { balanceType: "Budgeted" } },
        }),
        "a budgeted custom report is budget-wide",
      ).toBe("InvalidRequest");
      expect(yield* names(), "a refused add creates no report").toEqual(before);

      const spending = yield* s.call("add_page_widget", {
        book,
        host: "payees",
        type: "spending-card",
        report: { settings: { mode: "single-month" } },
      });

      expect(spending.availability).toBe("available");

      for (let i = 0; i < 3; i += 1) {
        yield* embed(book, worth.id);
      }

      expect(yield* refused({ type: "net-worth-card", reportId: worth.id })).toBe("InvalidRequest");
    }),
  );

  it.effect("moves, configures and removes widgets in a contiguous stack", () =>
    Effect.gen(function* movesConfiguresAndRemovesWidgetsIn() {
      const { book } = yield* setup();
      const worth = yield* netWorth(book);

      const [a, b, c] = [
        yield* embed(book, worth.id),
        yield* embed(book, worth.id),
        yield* embed(book, worth.id),
      ];

      const moved = yield* s.call("move_page_widget", { book, id: c.id, index: 0 });
      expect(moved.widgets.map((w: Widget) => [w.id, w.y])).toEqual([
        [c.id, 0],
        [a.id, 1],
        [b.id, 2],
      ]);
      yield* s.call("undo", { book });
      expect((yield* stack(book)).map((w) => w.id)).toEqual([a.id, b.id, c.id]);
      yield* s.call("redo", { book });
      yield* s.call("move_page_widget", { book, id: c.id, index: 0 });
      yield* s.call("undo", { book });
      expect(
        (yield* stack(book)).map((w) => w.id),
        "moving to where it already is writes nothing, so undo takes back the real move",
      ).toEqual([a.id, b.id, c.id]);
      expect((yield* s.fails("move_page_widget", { book, id: a.id, index: 3 }))._tag).toBe(
        "InvalidRequest",
      );

      expect((yield* s.fails("update_widget", { book, id: a.id, width: 6 }))._tag).toBe(
        "InvalidRequest",
      );
      expect((yield* s.fails("update_widgets", { book, widgets: [{ id: a.id, y: 2 }] }))._tag).toBe(
        "InvalidRequest",
      );

      const titled = yield* s.call("update_widget", {
        book,
        id: a.id,
        config: { ...config({ mode: "fixed", value: { mode: "offbudget" } }), title: "Off budget" },
      });

      expect(titled.config).toMatchObject({
        title: "Off budget",
        scope: { accounts: { mode: "fixed", value: { mode: "offbudget" } } },
      });

      yield* s.call("remove_widget", { book, id: a.id });
      expect((yield* stack(book)).map((w) => [w.id, w.y])).toEqual([
        [b.id, 0],
        [c.id, 1],
      ]);
      yield* s.call("undo", { book });
      expect((yield* stack(book)).map((w) => w.id)).toEqual([a.id, b.id, c.id]);
    }),
  );

  it.effect(
    "goes with its saved report, and turns unavailable if the report stops following accounts",
    () =>
      Effect.gen(function* goesWithItsSavedReportAnd() {
        const { book } = yield* setup();
        const worth = yield* netWorth(book);
        const widget = yield* embed(book, worth.id);
        const usage = yield* s.call("get_saved_report_usage", { book, id: worth.id });
        expect(usage.placements).toEqual([
          expect.objectContaining({
            id: widget.id,
            host: "transactions",
            pageName: "Transactions",
          }),
        ]);
        yield* s.call("delete_saved_report", {
          book,
          id: worth.id,
          expectedPlacementIds: [widget.id],
        });
        expect(yield* stack(book)).toEqual([]);
        yield* s.call("undo", { book });
        expect((yield* stack(book)).map((w) => w.id)).toEqual([widget.id]);

        const custom = yield* s.call("add_page_widget", {
          book,
          host: "payees",
          type: "custom-report",
          report: { name: "Payments" },
        });

        yield* s.call("update_saved_report", {
          book,
          id: present(custom.reportId),
          settings: { balanceType: "Budgeted" },
        });
        expect(present((yield* stack(book, "payees"))[0]).availability).toBe("unsupported");
      }),
  );

  it.effect("lets a dashboard placement fix a scope only where its report follows one", () =>
    Effect.gen(function* letsADashboardPlacementFixA() {
      const { book, checking } = yield* setup();
      const [page] = yield* s.call("list_dashboard_pages", { book });
      const worth = yield* netWorth(book);

      const fixed = yield* s.call("add_widget", {
        book,
        pageId: present(page).id,
        type: "net-worth-card",
        reportId: worth.id,
        config: config({ mode: "fixed", value: only(checking.id) }),
      });

      expect(fixed.availability).toBe("available");

      const budget = yield* s.call("create_saved_report", {
        book,
        name: "Analysis",
        definition: {
          version: 1,
          type: "budget-analysis",
          settings: {},
          scope: { accounts: { mode: "all" } },
        },
      });

      const refused = Effect.fnUntraced(function* refused(type: string, extra: LooseInput) {
        const widget = {
          book,
          pageId: present(page).id,
          type,
          config: { ...config({ mode: "fixed", value: { mode: "budgeted" } }), ...extra },
        };

        return (yield* s.fails(
          "add_widget",
          extra.settings === undefined ? { ...widget, reportId: budget.id } : widget,
        ))._tag;
      });

      expect(yield* refused("budget-analysis-card", {})).toBe("InvalidRequest");
      expect(yield* refused("recent-transactions", { settings: {} })).toBe("InvalidRequest");
    }),
  );
});
