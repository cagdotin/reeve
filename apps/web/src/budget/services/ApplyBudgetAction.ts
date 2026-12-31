import { Api } from "@reeve/contract/api";
import { UiHttpApi } from "effect/ui";
import { refreshesBook } from "#api/book-data";
import { ReeveClient } from "#api/services/ReeveClient";

export class ApplyBudgetAction extends UiHttpApi.CommandService<ApplyBudgetAction>()(
  "budget/ApplyBudgetAction",
  {
    api: Api,
    client: ReeveClient,
    group: "operations",
    endpoint: "apply_budget_action",
    invalidates: refreshesBook,
  },
) {}
