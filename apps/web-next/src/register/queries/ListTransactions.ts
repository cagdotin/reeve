import { Api } from "@reeve/contract/api";
import { UiHttpApi } from "effect/ui";
import { BookData, FRESH } from "#api/book-data";
import { ReeveClient } from "#api/services/ReeveClient";

export class ListTransactions extends UiHttpApi.QueryService<ListTransactions>()(
  "register/ListTransactions",
  {
    api: Api,
    client: ReeveClient,
    group: "operations",
    endpoint: "list_transactions",
    staleTime: FRESH,
    tags: [BookData],
  },
) {}
