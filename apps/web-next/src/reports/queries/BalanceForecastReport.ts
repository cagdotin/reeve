import { Api } from "@reeve/contract/api";
import { UiHttpApi } from "effect/ui";
import { BookData, FRESH } from "#api/book-data";
import { ReeveClient } from "#api/services/ReeveClient";

export class BalanceForecastReport extends UiHttpApi.QueryService<BalanceForecastReport>()(
  "reports/BalanceForecastReport",
  {
    api: Api,
    client: ReeveClient,
    group: "operations",
    endpoint: "balance_forecast_report",
    staleTime: FRESH,
    tags: [BookData],
  },
) {}
