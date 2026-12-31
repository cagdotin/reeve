import type { DashboardPage } from "@reeve/contract/catalog";
import { Layer, Option, Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Component, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { Button } from "@reeve/ui/button";
import { Empty } from "@reeve/ui/empty";
import { Icon } from "@reeve/ui/icon";
import { ChartColumn, ChevronDown, LayoutGrid, Plus } from "@reeve/ui/icons";
import { Toggle } from "@reeve/ui/toggle";
import { AccountDialog } from "#accounts/components/AccountDialog";
import { allOfBook, ofBook } from "#api/book-data";
import { ListAccounts, ListDashboards } from "#api/operations";
import { OpenBook } from "#books/components/OpenBook";
import { BudgetPane } from "#budget/components/BudgetPane";
import { budgetPane } from "#budget/request";
import { Pane } from "#pane/components/Pane";
import { InspectDeletion } from "#register/services/InspectDeletion";
import { AppRoute } from "#routes";
import { Page, QueryBody } from "#shell/components/Page";
import { PageAlert } from "#shell/components/PageAlert";
import { chooseDashboard } from "../choose.ts";
import { ArrangeWidgets } from "../services/ArrangeWidgets.ts";
import { DashboardActions } from "./DashboardActions.ts";
import { DashboardGrid } from "./DashboardGrid.ts";
import { DashboardSelector } from "./DashboardSelector.ts";
import { WidgetGallery } from "./WidgetGallery.ts";

const HomePageMessage = UiSchema.TaggedEnum({
  ToggledEditing: { editing: Schema.Boolean },
  ClickedAddWidget: {},
  AddedWidget: { id: Schema.String },
  ClosedGallery: {},
  ClickedAddAccount: {},
  ClosedAccount: {},
});

const HomePageDefinition = Html.component({
  name: "HomePage",
  props: Schema.Struct({ route: AppRoute.subset(["Home"]) }),
  model: Schema.Struct({
    editing: Schema.Boolean,
    addingAccount: Schema.Boolean,
    choosing: Schema.Boolean,
    added: Schema.NullOr(Schema.String),
  }),
  message: HomePageMessage,
  reads: { book: OpenBook, pane: Pane },
  queries: {
    dashboards: { query: ListDashboards, args: ofBook },
    accounts: { query: ListAccounts, args: allOfBook },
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
    const idle = shown === undefined || shown.widgets.length === 0;
    return h.div.class("contents").children(
      Button(h, { variant: "ghost", disabled: shown === undefined })
        .attrs({ "aria-label": "Add widget", title: "Add widget" })
        .on("click", HomePageMessage.ClickedAddWidget())
        .children(Icon(h, Plus), h.span.class("max-md:hidden").children("Add widget")),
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
  init: () => ({ editing: false, addingAccount: false, choosing: false, added: null }),
  update: {
    ToggledEditing: ($, { editing }) => $.evolve({ editing }),
    ClickedAddWidget: ($) => $.evolve({ choosing: true }),
    AddedWidget: ($, { id }) => $.evolve({ choosing: false, added: id }),
    ClosedGallery: ($) => $.evolve({ choosing: false }),
    ClickedAddAccount: ($) => $.evolve({ addingAccount: true }),
    ClosedAccount: ($) => $.evolve({ addingAccount: false }),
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
                        added: model.added,
                      },
                    }),
              ),
        ),
        shown === undefined
          ? null
          : WidgetGallery(h, {
              props: { open: model.choosing, page: shown.id },
              onEmit: {
                Added: ({ id }) => HomePageMessage.AddedWidget({ id }),
                Closed: () => HomePageMessage.ClosedGallery(),
              },
            }),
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

const homeLayer = Layer.mergeAll(ArrangeWidgets.layer, InspectDeletion.layer);

export const HomePage = HomePageNoDeps.pipe(Component.provide(homeLayer));
