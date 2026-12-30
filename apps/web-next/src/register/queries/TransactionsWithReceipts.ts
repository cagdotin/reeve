import { Api } from "@reeve/contract/api";
import { UiHttpApi } from "effect/ui";
import { BookData, FRESH } from "#api/book-data";
import { ReeveClient } from "#api/services/ReeveClient";

export class TransactionsWithReceipts extends UiHttpApi.QueryService<TransactionsWithReceipts>()(
  "register/TransactionsWithReceipts",
  {
    api: Api,
    client: ReeveClient,
    group: "operations",
    endpoint: "transactions_with_receipts",
    staleTime: FRESH,
    tags: [BookData],
  },
) {}
