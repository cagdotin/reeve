import { defineFacet, Translations } from "@earendil-works/pi-roam/v1";
import {
  appView,
  MonitoringIcon,
  pageHold,
  thingPage,
  workspacePage,
} from "@earendil-works/pi-roam/v1/web";
import { homePart } from "@earendil-works/pi-roam/v1/web/home";
import { ReeveAppView } from "./app.tsx";
import { Budget, LedgerKind, ReeveApp } from "./contract.ts";
import { messages } from "./messages.ts";
import { reevePlugin } from "./plugin.ts";
import { ReeveHold } from "./reeve-hold.tsx";
import { reeveRoute, SETTINGS_ROUTE } from "./route.ts";
import { ReeveTile } from "./tile.tsx";

export default defineFacet((_host, self) => {
  appView(self, {
    id: ReeveApp,
    title: messages.message("title"),
    icon: MonitoringIcon,
    component: ReeveAppView,
    route: reeveRoute,
    settingsPiece: SETTINGS_ROUTE,
  });
  homePart(self, { slot: "tile", part: reevePlugin.id("tile"), component: ReeveTile });
  workspacePage(self, Budget, { title: messages.message("budget"), icon: MonitoringIcon });
  thingPage(self, LedgerKind, {
    title: messages.message("ledger"),
    icon: MonitoringIcon,
    views: [],
    configuration: true,
  });
  pageHold(self, ReeveHold);
  self.contribute(Translations, messages.translations);
});
