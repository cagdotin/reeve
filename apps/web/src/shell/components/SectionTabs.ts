import { Schema } from "effect";
import { Html } from "effect/ui/html";
import { Segments } from "@reeve/ui/segments";
import { scopeAt, scopeSearch } from "#accounts/scope";
import { docTabs } from "#docs/doc-tabs";
import { AppRoute } from "#routes";
import { destinationOf, isTabAt, REGISTER_ALL } from "../nav.ts";
import { pathOf } from "../place.ts";
import { tabHref } from "../trail.ts";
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
        item: ({ active, href, key }, look) =>
          h.a
            .key(key)
            .class(look.class)
            .attrs({
              href,
              "aria-current": active ? "page" : undefined,
              draggable: "false",
              "data-segment": "",
            })
            .children(look.label),
      }),
    );

export const SectionTabs = Html.component({
  name: "SectionTabs",
  props: Schema.Struct({ route: AppRoute }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { trail: Trail },
}).make({
  init: () => null,
  update: ($) => $.model,
  view: (h) => {
    const path = pathOf(h.props.route);
    const docs = docTabs(path);
    if (docs !== undefined) {
      return tabBar(h, "docs", docs);
    }
    const destination = destinationOf(path);
    const scope = scopeAt(h.props.route);
    return tabBar(
      h,
      destination?.id ?? "none",
      (destination?.tabs ?? []).map((tab) => ({
        key: tab.to,
        label: tab.label,
        href: destination?.scoped === true ? withScope(tab.to, scope) : tabHref(h.reads.trail, tab),
        active: isTabAt(tab, path),
      })),
    );
  },
});
