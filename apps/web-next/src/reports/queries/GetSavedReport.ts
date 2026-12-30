import { Api } from "@reeve/contract/api";
import { UiHttpApi } from "effect/ui";
import { BookData, FRESH } from "#api/book-data";
import { ReeveClient } from "#api/services/ReeveClient";

export class GetSavedReport extends UiHttpApi.QueryService<GetSavedReport>()(
  "reports/GetSavedReport",
  {
    api: Api,
    client: ReeveClient,
    group: "operations",
    endpoint: "get_saved_report",
    staleTime: FRESH,
    tags: [BookData],
  },
) {}
