import { Api } from "@reeve/contract/api";
import { UiHttpApi } from "effect/ui";
import { refreshesBook } from "#api/book-data";
import { ReeveClient } from "#api/services/ReeveClient";

export class DeleteDashboard extends UiHttpApi.CommandService<DeleteDashboard>()(
  "dashboards/DeleteDashboard",
  {
    api: Api,
    client: ReeveClient,
    group: "operations",
    endpoint: "delete_dashboard_page",
    invalidates: refreshesBook,
  },
) {}
