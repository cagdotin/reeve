import { describe, layer } from "@effect/vitest";
import { StorageError } from "@reeve/contract";
import { Deferred, Effect, Layer, Option, Schema } from "effect";
import { Component } from "effect/ui";
import { Html } from "effect/ui/html";
import { HtmlLocator, HtmlPlay } from "effect/ui/html/testing";
import * as operations from "#api/operations";
import { BudgetPageNoDeps } from "#budget/components/BudgetPage";
import { SavedView } from "#budget/queries/SavedView";
import { UNFOLDED } from "#budget/folding";
import { HomePage } from "#dashboards/components/HomePage";
import { pageAt } from "#pages";
import { PayeesPage } from "#payees/components/PayeesPage";
import { ProductsPage } from "#products/components/ProductsPage";
import { ReceiptsPage } from "#receipts/components/ReceiptsPage";
import { RegisterPage } from "#register/components/RegisterPage";
import { InspectDeletion } from "#register/services/InspectDeletion";
import { TagsPage } from "#reports/components/TagsPage";
import { AppRoute } from "#routes";
import { Screen } from "#shell/components/Screen";
import { RulesPage } from "#rules/components/RulesPage";
import { DismissedKeys } from "#schedules/queries/DismissedKeys";
import { SchedulesPageNoDeps } from "#schedules/components/SchedulesPage";
import { SaveDismissed } from "#schedules/services/SaveDismissed";
import { Dismissed } from "#schedules/services/Dismissed";
import { CheckTemplates } from "#targets/services/CheckTemplates";
import {
  account,
  budgetCell,
  budgetMonth,
  budgetView,
  category,
  categoryGroup,
  dashboard,
  payeeActivity,
  payeeOverview,
  productOverview,
  receiptOverview,
  registerRow,
  ruleActivity,
  ruleOverview,
  scheduleActivity,
  scheduleOverview,
  tag,
} from "#testing/fixtures";
import { app, hostAt, shellProviders } from "#testing/page-setup";

const onComputer = Component.provide([
  { provider: Screen, props: () => ({ initialPhone: false }) },
  ...shellProviders,
]);

type Gate = <A>(value: A) => Effect.Effect<A, StorageError>;

const dismissedLayer = Layer.mergeAll(DismissedKeys.layer, SaveDismissed.layer).pipe(
  Layer.provide(Dismissed.layerBrowser),
);

const groceries = categoryGroup("Everyday", [category("Food", "Everyday")]);

const pages = [
  {
    name: "Rules",
    action: "New rule",
    row: /kept rule/u,
    open: (gate: Gate) =>
      HtmlPlay.make(
        RulesPage.pipe(
          Component.provide(
            Layer.merge(
              app,
              operations.RuleActivity.toLayer(() =>
                gate(
                  ruleOverview([
                    ruleActivity("one", {
                      actions: [{ op: "set", field: "notes", value: "kept rule" }],
                    }),
                  ]),
                ),
              ),
            ),
          ),
          onComputer,
        ),
        { route: AppRoute.Rules() },
      ),
  },
  {
    name: "Payees",
    action: "New payee",
    row: /Grocer/u,
    open: (gate: Gate) =>
      HtmlPlay.make(
        PayeesPage.pipe(
          Component.provide(
            Layer.mergeAll(
              app,
              operations.PayeeActivity.toLayer(() =>
                gate(payeeOverview([payeeActivity("Grocer", { transactionCount: 1 })])),
              ),
              operations.ListPayees.toLayer(() => Effect.succeed([])),
            ),
          ),
          onComputer,
        ),
        { route: AppRoute.Payees() },
      ),
  },
  {
    name: "Schedules",
    action: "New schedule",
    row: /Rent/u,
    open: (gate: Gate) =>
      HtmlPlay.make(
        SchedulesPageNoDeps.pipe(
          Component.provide(
            Layer.mergeAll(
              app,
              dismissedLayer,
              operations.ScheduleActivity.toLayer(() =>
                gate(scheduleOverview([scheduleActivity("Rent")])),
              ),
              operations.FindSchedules.toLayer(() => Effect.succeed([])),
            ),
          ),
          onComputer,
        ),
        { route: AppRoute.Schedules() },
      ),
  },
  {
    name: "Home",
    action: "Add widget",
    row: /This dashboard is empty/u,
    open: (gate: Gate) =>
      HtmlPlay.make(
        HomePage.pipe(
          Component.provide(
            Layer.mergeAll(
              app,
              operations.ListDashboards.toLayer(() => gate([dashboard("Money")])),
              operations.ListAccounts.toLayer(() => Effect.succeed([account("Checking")])),
            ),
          ),
          onComputer,
        ),
        { route: AppRoute.Home() },
      ),
  },
  {
    name: "Tags report",
    action: "New tag",
    row: /#holiday/u,
    open: (gate: Gate) =>
      HtmlPlay.make(
        TagsPage.pipe(
          Component.provide(
            Layer.merge(
              app,
              operations.ListTags.toLayer(() => gate([tag("holiday")])),
            ),
          ),
          onComputer,
        ),
        { route: AppRoute.ReportTags() },
      ),
  },
  {
    name: "Budget",
    action: "New",
    row: /Food/u,
    open: (gate: Gate) =>
      HtmlPlay.make(
        BudgetPageNoDeps.pipe(
          Component.provide(
            Layer.mergeAll(
              app,
              CheckTemplates.layer.pipe(Layer.provide(app)),
              InspectDeletion.layer.pipe(Layer.provide(app)),
              SavedView.toLayer(() => Effect.succeed({ count: 1, folding: UNFOLDED })),
              operations.GetBudget.toLayer(({ query }) =>
                gate(
                  budgetView(
                    [groceries],
                    [
                      budgetMonth(query.month ?? "2027-01", {
                        categories: [budgetCell("Food")],
                        groups: [budgetCell("Everyday")],
                      }),
                    ],
                  ),
                ),
              ),
              operations.ListTargets.toLayer(() => Effect.succeed([])),
            ),
          ),
          onComputer,
        ),
        { route: AppRoute.Budget() },
      ),
  },
  {
    name: "Receipts",
    action: "New receipt",
    row: /receipt/iu,
    open: (gate: Gate) =>
      HtmlPlay.make(
        ReceiptsPage.pipe(
          Component.provide(
            Layer.mergeAll(
              app,
              operations.ReceiptActivity.toLayer(() => gate(receiptOverview())),
              operations.ListReceipts.toLayer(() => Effect.succeed({ receipts: [], total: 0 })),
            ),
          ),
          onComputer,
        ),
        { route: AppRoute.Receipts() },
      ),
  },
  {
    name: "Products",
    action: "New product",
    row: /product/iu,
    open: (gate: Gate) =>
      HtmlPlay.make(
        ProductsPage.pipe(
          Component.provide(
            Layer.mergeAll(
              app,
              operations.ProductActivity.toLayer(() => gate(productOverview())),
              operations.ListItemCategories.toLayer(() => Effect.succeed([])),
            ),
          ),
          onComputer,
        ),
        { route: AppRoute.Products() },
      ),
  },
];

const register = (gates: { readonly accounts: Gate; readonly rows: Gate }) =>
  HtmlPlay.make(
    RegisterPage.pipe(
      Component.provide(
        Layer.mergeAll(
          app,
          operations.ListAccounts.toLayer(() =>
            gates.accounts([account("checking", { name: "Checking" })]),
          ),
          operations.ListTransactions.toLayer(() =>
            gates.rows({
              rows: [registerRow("a", { notes: "Starting Balance" })],
              total: 1,
            }),
          ),
          operations.ListCategories.toLayer(() => Effect.succeed([])),
          operations.ListPayees.toLayer(() => Effect.succeed([])),
        ),
      ),
      onComputer,
    ),
    { route: AppRoute.Register({ params: { account: "checking" } }) },
  );

const ready: Gate = (value) => Effect.succeed(value);

const gated = Effect.gen(function* gated() {
  const data = yield* Deferred.make<null, StorageError>();
  const gate: Gate = (value) => Deferred.await(data).pipe(Effect.as(value));
  return {
    gate,
    arrive: Deferred.succeed(data, null),
    fail: Deferred.fail(data, new StorageError({ message: "The disk is gone", cause: null })),
  };
});

const button = (name: string) => HtmlLocator.role("button", { name });

const spinner = HtmlLocator.role("status", { name: "Loading" });

const alert = HtmlLocator.role("alert");

layer(hostAt("/"), { buildPerTest: true })("a page's data", (it) => {
  describe.each(pages)("$name", ({ action, open, row }) => {
    it.effect("waits with a spinner and its action disabled until it comes", () =>
      Effect.gen(function* waits() {
        const data = yield* gated;
        const play = yield* open(data.gate);
        yield* play.expect(button(action)).toBeDisabled();
        yield* play.expect(spinner).toExist();
        yield* play.expect(alert).toBeAbsent();
        yield* data.arrive;
        yield* play.expect(button(action)).toBeEnabled();
        yield* play.expect(spinner).toBeAbsent();
        yield* play.expect(HtmlLocator.role("main")).toHaveText(row);
      }),
    );

    it.effect("that cannot load is said in an alert, not a spinner, with its action disabled", () =>
      Effect.gen(function* fails() {
        const data = yield* gated;
        const play = yield* open(data.gate);
        yield* data.fail;
        yield* play.expect(alert).toHaveText("This could not be loadedThe disk is gone");
        yield* play.expect(spinner).toBeAbsent();
        yield* play.expect(button(action)).toBeDisabled();
      }),
    );
  });

  describe("an account's register", () => {
    it.effect("keeps the account's actions disabled until the account loads", () =>
      Effect.gen(function* actions() {
        const data = yield* gated;
        const play = yield* register({ accounts: data.gate, rows: ready });
        yield* play.expect(button("Account actions")).toBeDisabled();
        yield* play.expect(button("Add note")).toBeDisabled();
        yield* data.arrive;
        yield* play.expect(button("Account actions")).toBeEnabled();
        yield* play.expect(button("Add note")).toBeEnabled();
      }),
    );

    it.effect("waits for its rows with a spinner until they come", () =>
      Effect.gen(function* waits() {
        const data = yield* gated;
        const play = yield* register({ accounts: ready, rows: data.gate });
        yield* play.expect(spinner).toExist();
        yield* play.expect(alert).toBeAbsent();
        yield* data.arrive;
        yield* play.expect(spinner).toBeAbsent();
        yield* play.expect(HtmlLocator.role("main")).toHaveText(/Starting Balance/u);
      }),
    );

    it.effect("that cannot load is said in an alert, with the account's actions still there", () =>
      Effect.gen(function* fails() {
        const data = yield* gated;
        const play = yield* register({ accounts: ready, rows: data.gate });
        yield* data.fail;
        yield* play.expect(alert).toHaveText("This could not be loadedThe disk is gone");
        yield* play.expect(spinner).toBeAbsent();
        yield* play.expect(button("Account actions")).toBeEnabled();
      }),
    );
  });

  describe("an address with no page", () => {
    it.effect("says so in the one main, under a title", () =>
      Effect.gen(function* missing() {
        const route = Option.getOrThrow(AppRoute.parse("/no-such-page"));
        const Shown = Html.component({
          name: "Shown",
          model: Schema.Null,
          message: Schema.Never,
        })
          .make({
            init: () => null,
            update: ($) => $.model,
            view: (h) => h.div(pageAt(h, route)),
          })
          .pipe(onComputer);
        const play = yield* HtmlPlay.make(Shown, {});
        yield* play.expect(HtmlLocator.role("main")).toHaveText("There is no such page.");
        yield* play.expect(HtmlLocator.role("main")).toHaveCount(1);
        yield* play.expect(HtmlLocator.role("heading", { level: 1, name: "Not found" })).toExist();
      }),
    );
  });
});
