import { Api } from "@reeve/contract/api";
import { UiHttpApi } from "effect/ui";
import { BookData, FRESH } from "#api/book-data";
import { ReeveClient } from "#api/services/ReeveClient";

export class MonteCarloReport extends UiHttpApi.QueryService<MonteCarloReport>()(
  "reports/MonteCarloReport",
  {
    api: Api,
    client: ReeveClient,
    group: "operations",
    endpoint: "monte_carlo_report",
    staleTime: FRESH,
    tags: [BookData],
  },
) {}
