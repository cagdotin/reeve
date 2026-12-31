import { Api } from "@reeve/contract/api";
import { UiHttpApi } from "effect/ui";
import { refreshesBook } from "#api/book-data";
import { ReeveClient } from "#api/services/ReeveClient";

export class SetBudget extends UiHttpApi.CommandService<SetBudget>()("budget/SetBudget", {
  api: Api,
  client: ReeveClient,
  group: "operations",
  endpoint: "set_budget",
  invalidates: refreshesBook,
}) {}
