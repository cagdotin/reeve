import { Api } from "@reeve/contract/api";
import { UiHttpApi } from "effect/ui";
import { BookData, FRESH } from "#api/book-data";
import { ReeveClient } from "#api/services/ReeveClient";

export class RunCustomReport extends UiHttpApi.QueryService<RunCustomReport>()(
  "reports/RunCustomReport",
  {
    api: Api,
    client: ReeveClient,
    group: "operations",
    endpoint: "run_custom_report",
    staleTime: FRESH,
    tags: [BookData],
  },
) {}
