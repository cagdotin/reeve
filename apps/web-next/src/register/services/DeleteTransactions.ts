import { Api } from "@reeve/contract/api";
import { UiHttpApi } from "effect/ui";
import { refreshesBook } from "#api/book-data";
import { ReeveClient } from "#api/services/ReeveClient";

export class DeleteTransactions extends UiHttpApi.CommandService<DeleteTransactions>()(
  "register/DeleteTransactions",
  {
    api: Api,
    client: ReeveClient,
    group: "operations",
    endpoint: "delete_transactions",
    invalidates: refreshesBook,
  },
) {}
