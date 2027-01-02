import type { DashboardPage } from "@reeve/contract/catalog";
import { Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Html } from "effect/ui/html";
import { Segments } from "@reeve/ui/segments";
import { scopeAt, scopeSearch } from "#accounts/scope";
import { ofBook } from "#api/book-data";
import { ListDashboards } from "#api/operations";
import { OpenBook } from "#books/components/OpenBook";
import { docTabs } from "#docs/doc-tabs";
import { AppRoute } from "#routes";
import { REGISTER_ALL } from "../nav.ts";
import { leadAt, pathOf, widgetOf } from "../place.ts";
import { listHref, tabHref } from "../trail.ts";
import { Trail } from "./Trail.ts";

const withScope = (to: string, scope: string) => {
  const search = new URLSearchParams(scopeSearch(scope)).toString();
  if (to === REGISTER_ALL) {
    return AppRoute.Register.href({ params: { account: scope } });
  }
  return search === "" ? to : `${to}?${search}`;
};

interface BarTab {
  readonly key: string;
  readonly label: string;
  readonly href: string;
  readonly active: boolean;
  readonly title?: string;
}

const tabBar = <M>(h: Html.H<M>, name: string, tabs: readonly BarTab[]) =>
  h.nav
    .class(
      "min-w-0 overflow-x-auto [scrollbar-width:none] app-no-drag max-md:sticky max-md:top-0 max-md:z-30 max-md:border-b max-md:bg-background max-md:px-4 max-md:py-1.5",
    )
    .attrs({ "aria-label": "Section", "data-slot": "section-tabs" })
    .children(
      Segments(h, {
        name,
        items: tabs,
        active: tabs.findIndex(({ active }) => active),
        item: ({ active, href, key, title }, look) =>
          h.a
            .key(key)
            .class(look.class)
            .attrs({
              href,
              title,
              "aria-current": active ? "page" : undefined,
              draggable: "false",
              "data-segment": "",
            })
            .children(look.label),
      }),
    );

const dashboardHref = (dashboards: readonly DashboardPage[], widget: string | undefined) => {
  const dashboard = dashboards.find(({ widgets }) => widgets.some(({ id }) => id === widget));
  return dashboard === undefined
    ? undefined
    : AppRoute.Home.href({ search: { dashboard: dashboard.id } });
};

export const SectionTabs = Html.component({
  name: "SectionTabs",
  props: Schema.Struct({ route: AppRoute }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { book: OpenBook, trail: Trail },
  queries: {
    dashboards: {
      query: ListDashboards,
      args: ({ props, reads }) =>
        widgetOf(props.route) === undefined ? undefined : ofBook({ reads }),
    },
  },
}).make({
  init: () => null,
  update: ($) => $.model,
  view: (h) => {
    const { route } = h.props;
    const { trail } = h.reads;
    const docs = docTabs(pathOf(route));
    if (docs !== undefined) {
      return tabBar(h, "docs", docs);
    }
    const lead = leadAt(route);
    if (lead.kind === "none") {
      return tabBar(h, "none", []);
    }
    const { destination, open, tab: shown } = lead;
    const scope = scopeAt(route);
    const dashboards = AsyncResult.getOrElse(h.queries.dashboards, () => []);
    return tabBar(
      h,
      destination.id,
      destination.tabs.map((tab) => {
        const active = tab === shown;
        const back = active && open;
        const href = back
          ? listHref(trail, tab, dashboardHref(dashboards, widgetOf(route)))
          : tabHref(trail, tab);
        return {
          key: tab.to,
          label: tab.label,
          href: destination.scoped === true ? withScope(tab.to, scope) : href,
          active,
          ...(back && { title: `Back to ${tab.label}` }),
        };
      }),
    );
  },
});
