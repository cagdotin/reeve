import { Api } from "@reeve/contract/api";
import { UiHttpApi } from "effect/ui";
import { BookData, FRESH } from "#api/book-data";
import { ReeveClient } from "#api/services/ReeveClient";

export class AgeOfMoneyReport extends UiHttpApi.QueryService<AgeOfMoneyReport>()(
  "reports/AgeOfMoneyReport",
  {
    api: Api,
    client: ReeveClient,
    group: "operations",
    endpoint: "age_of_money_report",
    staleTime: FRESH,
    tags: [BookData],
  },
) {}
