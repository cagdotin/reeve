import { Api } from "@reeve/contract/api";
import { UiHttpApi } from "effect/ui";
import { refreshesBook } from "#api/book-data";
import { ReeveClient } from "#api/services/ReeveClient";

export class SetDefaultDashboard extends UiHttpApi.CommandService<SetDefaultDashboard>()(
  "dashboards/SetDefaultDashboard",
  {
    api: Api,
    client: ReeveClient,
    group: "operations",
    endpoint: "set_default_dashboard",
    invalidates: refreshesBook,
  },
) {}
