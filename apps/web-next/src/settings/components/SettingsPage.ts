import { Schema } from "effect";
import { Html } from "effect/ui/html";
import { AppRoute } from "#routes";
import { DESTINATIONS, isTabAt } from "#shell/nav";
import { Page } from "#shell/components/Page";
import { SidebarLayer } from "#shell/components/SidebarLayer";
import { pathOf } from "#shell/place";

const TABS = DESTINATIONS.find(({ id }) => id === "settings")?.tabs ?? [];

export const SettingsPage = Html.component({
  name: "SettingsPage",
  props: Schema.Struct({ route: AppRoute.subset(["Settings"]) }),
  model: Schema.Null,
  message: Schema.Never,
}).make({
  init: () => null,
  update: ($) => $.model,
  view: (h) => {
    const path = pathOf(h.props.route);

    return Page(h, {
      title: TABS.find((tab) => isTabAt(tab, path))?.label ?? "Settings",
      width: "window",
      children: [
        SidebarLayer(h, {
          props: {
            title: "Settings",
            navLabel: "Section",
            groups: [
              {
                id: "sections",
                items: TABS.map((tab) => ({
                  to: tab.to,
                  label: tab.label,
                  icon: tab.icon,
                  keywords: tab.keywords,
                  active: isTabAt(tab, path),
                })),
              },
            ],
          },
        }),
        h.p
          .class("p-(--page-gutter) text-sm text-muted-foreground")
          .children("This page is not ported yet."),
      ],
    });
  },
});
