import { Api } from "@reeve/contract/api";
import { UiHttpApi } from "effect/ui";
import { BookData, FRESH } from "#api/book-data";
import { ReeveClient } from "#api/services/ReeveClient";

export class ListSavedReports extends UiHttpApi.QueryService<ListSavedReports>()(
  "reports/ListSavedReports",
  {
    api: Api,
    client: ReeveClient,
    group: "operations",
    endpoint: "list_saved_reports",
    staleTime: FRESH,
    tags: [BookData],
  },
) {}
