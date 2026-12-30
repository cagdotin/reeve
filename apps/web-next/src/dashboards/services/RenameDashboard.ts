import { Api } from "@reeve/contract/api";
import { UiHttpApi } from "effect/ui";
import { refreshesBook } from "#api/book-data";
import { ReeveClient } from "#api/services/ReeveClient";

export class RenameDashboard extends UiHttpApi.CommandService<RenameDashboard>()(
  "dashboards/RenameDashboard",
  {
    api: Api,
    client: ReeveClient,
    group: "operations",
    endpoint: "rename_dashboard_page",
    invalidates: refreshesBook,
  },
) {}
