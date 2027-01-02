import { Layer, Schema } from "effect";
import { Component } from "effect/ui";
import { Html } from "effect/ui/html";
import { BankSettings } from "#banks/components/BankSettings";
import { CopyText } from "#components/services/CopyText";
import { HostFeatures } from "#host/components/HostFeatures";
import { AppRoute } from "#routes";
import { Page } from "#shell/components/Page";
import { SidebarLayer } from "#shell/components/SidebarLayer";
import { DESTINATIONS, isTabAt } from "#shell/nav";
import { pathOf } from "#shell/place";
import { ServerAddress } from "../queries/ServerAddress.ts";
import { AgentsSettings } from "./AgentsSettings.ts";
import { AppearanceSettings } from "./AppearanceSettings.ts";
import { BooksSettings } from "./BooksSettings.ts";
import { GeneralSettings } from "./GeneralSettings.ts";
import { needsAComputer, NotInTheDemo } from "./not-in-the-demo.ts";
import { SectionHead } from "./SectionHead.ts";

const TABS = DESTINATIONS.find(({ id }) => id === "settings")?.tabs ?? [];

const settingsLayer = Layer.mergeAll(CopyText.layerBrowser, ServerAddress.layer);

const SettingsPageNoDeps = Html.component({
  name: "SettingsPage",
  props: Schema.Struct({ route: AppRoute.subset(["Settings"]) }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { host: HostFeatures },
}).make({
  init: () => null,
  update: ($) => $.model,
  view: (h) => {
    const { route } = h.props;
    const { section } = route.params;
    const path = pathOf(route);
    const title = TABS.find((tab) => isTabAt(tab, path))?.label ?? "Settings";
    const sections = {
      general: () => GeneralSettings(h, { key: section }),
      books: () => BooksSettings(h, { key: section }),
      banks: () => BankSettings(h, { key: section }),
      appearance: () => AppearanceSettings(h, { key: section }),
      agents: () => AgentsSettings(h, { key: section }),
    };

    return Page(h, {
      title,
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
        SectionHead(h, { props: { section, title } }),
        h.reads.host.demo && needsAComputer(section)
          ? NotInTheDemo(h, section)
          : sections[section](),
      ],
    });
  },
});

export const SettingsPage = SettingsPageNoDeps.pipe(Component.provide(settingsLayer));
