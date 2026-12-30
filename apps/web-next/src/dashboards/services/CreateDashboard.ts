import { Api } from "@reeve/contract/api";
import { UiHttpApi } from "effect/ui";
import { refreshesBook } from "#api/book-data";
import { ReeveClient } from "#api/services/ReeveClient";

export class CreateDashboard extends UiHttpApi.CommandService<CreateDashboard>()(
  "dashboards/CreateDashboard",
  {
    api: Api,
    client: ReeveClient,
    group: "operations",
    endpoint: "create_dashboard_page",
    invalidates: refreshesBook,
  },
) {}
