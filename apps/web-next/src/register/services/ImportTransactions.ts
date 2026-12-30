import { Api } from "@reeve/contract/api";
import { UiHttpApi } from "effect/ui";
import { refreshesBook } from "#api/book-data";
import { ReeveClient } from "#api/services/ReeveClient";

export class ImportTransactions extends UiHttpApi.CommandService<ImportTransactions>()(
  "register/ImportTransactions",
  {
    api: Api,
    client: ReeveClient,
    group: "operations",
    endpoint: "import_transactions",
    invalidates: refreshesBook,
  },
) {}
