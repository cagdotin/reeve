import { Api } from "@reeve/contract/api";
import { UiHttpApi } from "effect/ui";
import { refreshesBook } from "#api/book-data";
import { ReeveClient } from "#api/services/ReeveClient";

export class ResetDashboard extends UiHttpApi.CommandService<ResetDashboard>()(
  "dashboards/ResetDashboard",
  {
    api: Api,
    client: ReeveClient,
    group: "operations",
    endpoint: "reset_dashboard_page",
    invalidates: refreshesBook,
  },
) {}
