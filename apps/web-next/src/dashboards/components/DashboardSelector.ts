import { DashboardPage } from "@reeve/contract/catalog";
import { Schema } from "effect";
import { Command, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { Button } from "@reeve/ui-next/button";
import { Icon } from "@reeve/ui-next/icon";
import { ChevronDown } from "@reeve/ui-next/icons";
import { Menu } from "@reeve/ui-next/menu";
import { writeTo } from "#api/book-data";
import { describeFailure, FailureSchema } from "#api/failure";
import { OpenBook } from "#books/components/OpenBook";
import { NameDialog } from "#components/NameDialog";
import { goToRoute } from "#navigation";
import { AppRoute } from "#routes";
import { notifyFailure } from "#toasts/services/Notify";
import { NEW_DASHBOARD, selectorMenu, SHOW } from "../dashboard-menus.ts";
import { CreateDashboard } from "../services/CreateDashboard.ts";
import { showsFresh } from "../services/shows-fresh.ts";

const DashboardSelectorMessage = UiSchema.TaggedEnum({
  PickedItem: { value: Schema.String },
  SavedName: { name: Schema.String },
  ClosedName: {},
  SucceededCreate: { id: Schema.String },
  FailedCreate: FailureSchema.fields,
});

export const dashboardAt = (id: string) => goToRoute(AppRoute.Home({ search: { dashboard: id } }));

export const DashboardSelector = Html.component({
  name: "DashboardSelector",
  props: Schema.Struct({ dashboards: Schema.Array(DashboardPage), shown: DashboardPage }),
  model: Schema.Struct({ naming: Schema.Boolean }),
  message: DashboardSelectorMessage,
  reads: { book: OpenBook },
}).make({
  init: () => ({ naming: false }),
  update: {
    PickedItem: ($, { value }) => {
      if (value === NEW_DASHBOARD) {
        return $.evolve({ naming: true });
      }

      return value.startsWith(SHOW) ? $.run(dashboardAt(value.slice(SHOW.length))) : $.model;
    },
    SavedName: ($, { name }) =>
      $.evolve({ naming: false }).run(
        CreateDashboard.make(writeTo($.reads.book, { name })).pipe(
          Command.match({
            onSuccess: ({ id }) => DashboardSelectorMessage.SucceededCreate({ id }),
            onFailure: (problem) => DashboardSelectorMessage.FailedCreate(describeFailure(problem)),
          }),
          showsFresh,
        ),
      ),
    ClosedName: ($) => $.evolve({ naming: false }),
    SucceededCreate: ($, { id }) => $.run(dashboardAt(id)),
    FailedCreate: ($, problem) => $.run(notifyFailure(problem)),
  },
  view: (h, { naming }) => {
    const { dashboards, shown } = h.props;

    return h.div.class("contents").children(
      Menu(h, {
        key: "dashboards",
        align: "start",
        groups: selectorMenu(dashboards, shown.id),
        onPick: (value) => DashboardSelectorMessage.PickedItem({ value }),
        trigger: (trigger) =>
          trigger({
            element: Button(h, { variant: "outline", class: "max-w-56" })
              .attr("aria-label", `Dashboard: ${shown.name}`)
              .children(h.span.class("truncate").children(shown.name), Icon(h, ChevronDown)),
          }),
      }),
      NameDialog(h, {
        props: { open: naming, title: "New dashboard", name: "" },
        onEmit: {
          Saved: ({ name }) => DashboardSelectorMessage.SavedName({ name }),
          Closed: () => DashboardSelectorMessage.ClosedName(),
        },
      }),
    );
  },
});
