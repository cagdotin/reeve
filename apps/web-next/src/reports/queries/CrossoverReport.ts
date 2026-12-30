import { Api } from "@reeve/contract/api";
import { UiHttpApi } from "effect/ui";
import { BookData, FRESH } from "#api/book-data";
import { ReeveClient } from "#api/services/ReeveClient";

export class CrossoverReport extends UiHttpApi.QueryService<CrossoverReport>()(
  "reports/CrossoverReport",
  {
    api: Api,
    client: ReeveClient,
    group: "operations",
    endpoint: "crossover_report",
    staleTime: FRESH,
    tags: [BookData],
  },
) {}
