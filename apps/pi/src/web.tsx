import { defineFacet, Translations } from "@earendil-works/pi-roam/v1";
import {
  appView,
  MonitoringIcon,
  pageHold,
  requestForm,
  thingPage,
  workspacePage,
} from "@earendil-works/pi-roam/v1/web";
import { homePart } from "@earendil-works/pi-roam/v1/web/home";
import { composerPart } from "@earendil-works/pi-roam/v1/web/transcript";
import { ReeveAppView } from "./app.tsx";
import { ApprovalForm } from "./approval-form.tsx";
import { Budget, LedgerKind, ReeveApp, ReeveApproval, ReviewKind } from "./contract.ts";
import { messages } from "./messages.ts";
import { reevePlugin } from "./plugin.ts";
import { ReeveHold } from "./reeve-hold.tsx";
import { REVIEW_READ, ReviewSettings } from "./review-settings.tsx";
import { reeveRoute, SETTINGS_ROUTE } from "./route.ts";
import { TakesAsked } from "./takes-asked.tsx";
import { ReeveTile } from "./tile.tsx";

export default defineFacet((_host, self) => {
  appView(self, {
    id: ReeveApp,
    title: messages.message("title"),
    icon: MonitoringIcon,
    component: ReeveAppView,
    route: reeveRoute,
    settingsPiece: SETTINGS_ROUTE,
    extendIntoTitleBar: true,
  });
  homePart(self, { slot: "tile", part: reevePlugin.id("tile"), component: ReeveTile });
  workspacePage(self, Budget, { title: messages.message("budget"), icon: MonitoringIcon });
  thingPage(self, LedgerKind, {
    title: messages.message("ledger"),
    icon: MonitoringIcon,
    views: [],
    configuration: true,
  });
  thingPage(self, ReviewKind, {
    title: messages.message("reviewer"),
    icon: MonitoringIcon,
    views: [],
    configuration: true,
    settings: { component: ReviewSettings, read: REVIEW_READ },
  });
  pageHold(self, ReeveHold);
  composerPart(self, {
    slot: "below",
    part: reevePlugin.id("takes-asked"),
    component: TakesAsked,
  });
  requestForm(self, ReeveApproval, ApprovalForm, { icon: MonitoringIcon });
  self.contribute(Translations, messages.translations);
});
