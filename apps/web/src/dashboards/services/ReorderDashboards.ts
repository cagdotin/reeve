import { Api } from "@reeve/contract/api";
import { UiHttpApi } from "effect/ui";
import { refreshesBook } from "#api/book-data";
import { ReeveClient } from "#api/services/ReeveClient";

export class ReorderDashboards extends UiHttpApi.CommandService<ReorderDashboards>()(
  "dashboards/ReorderDashboards",
  {
    api: Api,
    client: ReeveClient,
    group: "operations",
    endpoint: "reorder_dashboard_pages",
    invalidates: refreshesBook,
  },
) {}
