import { Api } from "@reeve/contract/api";
import { UiHttpApi } from "effect/ui";
import { BookData, FRESH } from "#api/book-data";
import { ReeveClient } from "#api/services/ReeveClient";

export class SpendingReport extends UiHttpApi.QueryService<SpendingReport>()(
  "reports/SpendingReport",
  {
    api: Api,
    client: ReeveClient,
    group: "operations",
    endpoint: "spending_report",
    staleTime: FRESH,
    tags: [BookData],
  },
) {}
