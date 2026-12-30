import { Api } from "@reeve/contract/api";
import { UiHttpApi } from "effect/ui";
import { BookData, FRESH } from "#api/book-data";
import { ReeveClient } from "#api/services/ReeveClient";

export class GetBudget extends UiHttpApi.QueryService<GetBudget>()("budget/GetBudget", {
  api: Api,
  client: ReeveClient,
  group: "operations",
  endpoint: "get_budget",
  staleTime: FRESH,
  tags: [BookData],
}) {}
