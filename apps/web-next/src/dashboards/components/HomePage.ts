import type { DashboardPage } from "@reeve/contract/catalog";
import { Layer, Option, Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Command, Component, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { Button } from "@reeve/ui-next/button";
import { Empty } from "@reeve/ui-next/empty";
import { Icon } from "@reeve/ui-next/icon";
import { ChartColumn, ChevronDown, LayoutGrid, Plus } from "@reeve/ui-next/icons";
import { Menu } from "@reeve/ui-next/menu";
import { Toggle } from "@reeve/ui-next/toggle";
import { AccountDialog } from "#accounts/components/AccountDialog";
import { ListAccounts } from "#accounts/queries/ListAccounts";
import { inBook } from "#api/book-data";
import { describeFailure, FailureSchema } from "#api/failure";
import { OpenBook } from "#books/components/OpenBook";
import { BudgetPane } from "#budget/components/BudgetPane";
import { BudgetTransactions } from "#budget/queries/BudgetTransactions";
import { GetBudget } from "#budget/queries/GetBudget";
import { budgetPane } from "#budget/request";
import { Pane } from "#pane/components/Pane";
import { recordEditorLayer } from "#register/layers";
import { ListTransactions } from "#register/queries/ListTransactions";
import { ListDashboards } from "#reports/queries/ListDashboards";
import { ListSavedReports } from "#reports/queries/ListSavedReports";
import { AppRoute } from "#routes";
import { ListScheduledTransactions } from "#schedules/queries/ListScheduledTransactions";
import { Page, QueryBody } from "#shell/components/Page";
import { PageAlert } from "#shell/components/PageAlert";
import { notifyFailure } from "#toasts/services/Notify";
import { chooseDashboard } from "../choose.ts";
import { addMenu, additionAt } from "../dashboard-menus.ts";
import { AddWidget } from "../services/AddWidget.ts";
import { ArrangeWidgets } from "../services/ArrangeWidgets.ts";
import { CopyWidget } from "../services/CopyWidget.ts";
import { CreateDashboard } from "../services/CreateDashboard.ts";
import { DeleteDashboard } from "../services/DeleteDashboard.ts";
import { DuplicateDashboard } from "../services/DuplicateDashboard.ts";
import { RemoveWidget } from "../services/RemoveWidget.ts";
import { RenameDashboard } from "../services/RenameDashboard.ts";
import { ReorderDashboards } from "../services/ReorderDashboards.ts";
import { ResetDashboard } from "../services/ResetDashboard.ts";
import { SetDefaultDashboard } from "../services/SetDefaultDashboard.ts";
import { UpdateWidget } from "../services/UpdateWidget.ts";
import { additionOf } from "../widget-specs.ts";
import { DashboardActions } from "./DashboardActions.ts";
import { DashboardGrid } from "./DashboardGrid.ts";
import { DashboardSelector } from "./DashboardSelector.ts";

const HomePageMessage = UiSchema.TaggedEnum({
  ToggledEditing: { editing: Schema.Boolean },
  PickedWidget: { page: Schema.String, value: Schema.String },
  ClickedAddAccount: {},
  ClosedAccount: {},
  FailedAddWidget: FailureSchema.fields,
});

const reported = {
  onSuccess: () => Component.noop,
  onFailure: (problem: { readonly message: string }) =>
    HomePageMessage.FailedAddWidget(describeFailure(problem)),
};

const HomePageDefinition = Html.component({
  name: "HomePage",
  props: Schema.Struct({ route: AppRoute.subset(["Home"]) }),
  model: Schema.Struct({ editing: Schema.Boolean, addingAccount: Schema.Boolean }),
  message: HomePageMessage,
  reads: { book: OpenBook, pane: Pane },
  queries: {
    dashboards: {
      query: ListDashboards,
      args: ({ reads }) => ({ params: { book: reads.book.id } }),
    },
    accounts: { query: ListAccounts, args: ({ reads }) => inBook(reads.book, {}) },
    reports: {
      query: ListSavedReports,
      args: ({ reads }) => ({ params: { book: reads.book.id } }),
    },
  },
});

const noAccounts = HomePageDefinition.fragment((h, adding: boolean) =>
  h.div.class("contents").children(
    PageAlert(h, {
      key: "no-accounts",
      variant: "info",
      title: "Start with an account",
      description: "Add the account you pay from. Its balance becomes your first money to budget.",
      action: Button(h, { variant: "ghost" })
        .on("click", HomePageMessage.ClickedAddAccount())
        .children(Icon(h, Plus), "Add account"),
    }),
    AccountDialog(h, {
      props: { open: adding },
      onEmit: { Closed: () => HomePageMessage.ClosedAccount() },
    }),
  ),
);

const actions = HomePageDefinition.fragment(
  (h, dashboards: readonly DashboardPage[], shown: DashboardPage | undefined, editing: boolean) => {
    const reports = AsyncResult.getOrElse(h.queries.reports, () => []);
    const idle = shown === undefined || shown.widgets.length === 0;

    return h.div.class("contents").children(
      Menu(h, {
        key: "add",
        align: "end",
        disabled: shown === undefined,
        groups: addMenu(reports),
        onPick: (value) =>
          shown === undefined ? undefined : HomePageMessage.PickedWidget({ page: shown.id, value }),
        trigger: (trigger) =>
          trigger({
            element: Button(h, { variant: "ghost" })
              .attrs({ "aria-label": "Add widget", title: "Add widget" })
              .children(Icon(h, Plus), h.span.class("max-md:hidden").children("Add widget")),
          }),
      }),
      Toggle(h, {
        pressed: editing,
        disabled: idle,
        class: "gap-1.5 px-2",
        onToggle: (next) => HomePageMessage.ToggledEditing({ editing: next }),
      })
        .attrs({ "aria-label": "Arrange widgets", title: "Move and resize widgets" })
        .children(
          Icon(h, LayoutGrid),
          h.span.class("max-md:hidden").children(editing ? "Done" : "Edit"),
        ),
      shown === undefined ? null : DashboardActions(h, { props: { dashboards, shown } }),
    );
  },
);

const waitingSelector = HomePageDefinition.fragment((h) =>
  Button(h, { variant: "outline", disabled: true }).children("Dashboard", Icon(h, ChevronDown)),
);

export const HomePageNoDeps = HomePageDefinition.make({
  init: () => ({ editing: false, addingAccount: false }),
  update: {
    ToggledEditing: ($, { editing }) => $.evolve({ editing }),
    PickedWidget: ($, { page, value }) => {
      const addition = additionAt(value);

      return addition === undefined
        ? $.model
        : $.run(
            AddWidget.make({
              params: { book: $.reads.book.id, pageId: page },
              payload:
                addition.kind === "saved"
                  ? { type: "custom-report", reportId: addition.reportId }
                  : additionOf(addition.type),
            }).pipe(Command.match(reported)),
          );
    },
    ClickedAddAccount: ($) => $.evolve({ addingAccount: true }),
    ClosedAccount: ($) => $.evolve({ addingAccount: false }),
    FailedAddWidget: ($, problem) => $.run(notifyFailure(problem)),
  },
  view: (h, model) => {
    const dashboards = AsyncResult.getOrElse(h.queries.dashboards, () => []);

    const { dashboard: shown, missing } = chooseDashboard(
      dashboards,
      h.props.route.search.dashboard,
    );

    const figure = budgetPane.shown(h.reads.pane);

    const accountless = Option.exists(
      AsyncResult.value(h.queries.accounts),
      (accounts) => accounts.length === 0,
    );

    return Page(h, {
      title: shown?.name ?? "Dashboards",
      context:
        shown === undefined
          ? waitingSelector(h)
          : DashboardSelector(h, { props: { dashboards, shown } }),
      actions: actions(h, dashboards, shown, model.editing),
      children: [
        QueryBody(h, h.queries.dashboards, () =>
          shown === undefined
            ? h.div
            : h.div.class("contents").children(
                missing
                  ? PageAlert(h, {
                      key: "missing",
                      variant: "info",
                      title: "That dashboard no longer exists",
                      description: `“${shown.name}” is shown instead.`,
                    })
                  : null,
                accountless ? noAccounts(h, model.addingAccount) : null,
                shown.widgets.length === 0
                  ? h.div.children(
                      Empty(h, {
                        icon: ChartColumn,
                        class: "py-16",
                        title: "This dashboard is empty",
                        description: "Add a widget to see your money or a report here.",
                      }),
                    )
                  : DashboardGrid(h, {
                      key: shown.id,
                      props: {
                        widgets: shown.widgets,
                        dashboards: dashboards.map(({ id, name }) => ({ id, name })),
                        editing: model.editing,
                      },
                    }),
              ),
        ),
        figure === null
          ? null
          : BudgetPane(h, {
              key: `records:${h.reads.pane.opened}`,
              props: { request: figure },
            }),
      ],
    });
  },
});

const homeLayer = Layer.mergeAll(
  AddWidget.layer,
  ArrangeWidgets.layer,
  BudgetTransactions.layer,
  CopyWidget.layer,
  CreateDashboard.layer,
  DeleteDashboard.layer,
  DuplicateDashboard.layer,
  GetBudget.layer,
  ListScheduledTransactions.layer,
  ListTransactions.layer,
  RemoveWidget.layer,
  RenameDashboard.layer,
  ReorderDashboards.layer,
  ResetDashboard.layer,
  SetDefaultDashboard.layer,
  UpdateWidget.layer,
  recordEditorLayer,
);

export const HomePage = HomePageNoDeps.pipe(Component.provide(homeLayer));
