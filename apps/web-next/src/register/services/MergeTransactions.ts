import { Api } from "@reeve/contract/api";
import { UiHttpApi } from "effect/ui";
import { refreshesBook } from "#api/book-data";
import { ReeveClient } from "#api/services/ReeveClient";

export class MergeTransactions extends UiHttpApi.CommandService<MergeTransactions>()(
  "register/MergeTransactions",
  {
    api: Api,
    client: ReeveClient,
    group: "operations",
    endpoint: "merge_transactions",
    invalidates: refreshesBook,
  },
) {}
