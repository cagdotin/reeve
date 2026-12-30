import { Api } from "@reeve/contract/api";
import { UiHttpApi } from "effect/ui";
import { BookData, FRESH } from "#api/book-data";
import { ReeveClient } from "#api/services/ReeveClient";

export class ListDashboards extends UiHttpApi.QueryService<ListDashboards>()(
  "reports/ListDashboards",
  {
    api: Api,
    client: ReeveClient,
    group: "operations",
    endpoint: "list_dashboard_pages",
    staleTime: FRESH,
    tags: [BookData],
  },
) {}
