import { Api } from "@reeve/contract/api";
import { UiHttpApi } from "effect/ui";
import { refreshesBook } from "#api/book-data";
import { ReeveClient } from "#api/services/ReeveClient";

export class DuplicateDashboard extends UiHttpApi.CommandService<DuplicateDashboard>()(
  "dashboards/DuplicateDashboard",
  {
    api: Api,
    client: ReeveClient,
    group: "operations",
    endpoint: "duplicate_dashboard_page",
    invalidates: refreshesBook,
  },
) {}
