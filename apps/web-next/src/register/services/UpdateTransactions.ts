import { Api } from "@reeve/contract/api";
import { UiHttpApi } from "effect/ui";
import { refreshesBook } from "#api/book-data";
import { ReeveClient } from "#api/services/ReeveClient";

export class UpdateTransactions extends UiHttpApi.CommandService<UpdateTransactions>()(
  "register/UpdateTransactions",
  {
    api: Api,
    client: ReeveClient,
    group: "operations",
    endpoint: "update_transactions",
    invalidates: refreshesBook,
  },
) {}
