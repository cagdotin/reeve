import { Api } from "@reeve/contract/api";
import { UiHttpApi } from "effect/ui";
import { BookData, FRESH } from "#api/book-data";
import { ReeveClient } from "#api/services/ReeveClient";

export class BudgetTransactions extends UiHttpApi.QueryService<BudgetTransactions>()(
  "budget/BudgetTransactions",
  {
    api: Api,
    client: ReeveClient,
    group: "operations",
    endpoint: "budget_transactions",
    staleTime: FRESH,
    tags: [BookData],
  },
) {}
