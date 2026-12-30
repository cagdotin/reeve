import { Schema } from "effect";
import { Html } from "effect/ui/html";
import { Segments } from "@reeve/ui-next/segments";
import { scopeAt, scopeSearch } from "#accounts/scope";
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
    const destination = destinationOf(path);
    const tabs = destination?.tabs ?? [];
    const scope = scopeAt(h.props.route);
    const active = tabs.findIndex((tab) => isTabAt(tab, path));

    return h.nav
      .class(
        "min-w-0 overflow-x-auto [scrollbar-width:none] app-no-drag max-md:sticky max-md:top-0 max-md:z-30 max-md:border-b max-md:bg-background max-md:px-4 max-md:py-1.5",
      )
      .attrs({ "aria-label": "Section", "data-slot": "section-tabs" })
      .children(
        Segments(h, {
          name: destination?.id ?? "none",
          items: tabs.map((tab) => ({ key: tab.to, label: tab.label, tab })),
          active,
          item: ({ key, tab }, look, index) =>
            h.a
              .key(key)
              .class(look.class)
              .attrs({
                href:
                  destination?.scoped === true
                    ? withScope(tab.to, scope)
                    : tabHref(h.reads.trail, tab),
                "aria-current": index === active ? "page" : undefined,
                draggable: "false",
                "data-segment": "",
              })
              .children(look.label),
        }),
      );
  },
});
