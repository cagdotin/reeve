import { Api } from "@reeve/contract/api";
import { UiHttpApi } from "effect/ui";
import { BookData, FRESH } from "#api/book-data";
import { ReeveClient } from "#api/services/ReeveClient";

export class SpendingTransactions extends UiHttpApi.QueryService<SpendingTransactions>()(
  "reports/SpendingTransactions",
  {
    api: Api,
    client: ReeveClient,
    group: "operations",
    endpoint: "spending_transactions",
    staleTime: FRESH,
    tags: [BookData],
  },
) {}
