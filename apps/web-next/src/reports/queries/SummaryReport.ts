import { Api } from "@reeve/contract/api";
import { UiHttpApi } from "effect/ui";
import { BookData, FRESH } from "#api/book-data";
import { ReeveClient } from "#api/services/ReeveClient";

export class SummaryReport extends UiHttpApi.QueryService<SummaryReport>()(
  "reports/SummaryReport",
  {
    api: Api,
    client: ReeveClient,
    group: "operations",
    endpoint: "summary_report",
    staleTime: FRESH,
    tags: [BookData],
  },
) {}
