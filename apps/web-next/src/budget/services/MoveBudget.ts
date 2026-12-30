import { Api } from "@reeve/contract/api";
import { UiHttpApi } from "effect/ui";
import { refreshesBook } from "#api/book-data";
import { ReeveClient } from "#api/services/ReeveClient";

export class MoveBudget extends UiHttpApi.CommandService<MoveBudget>()("budget/MoveBudget", {
  api: Api,
  client: ReeveClient,
  group: "operations",
  endpoint: "move_budget",
  invalidates: refreshesBook,
}) {}
