import { Api } from "@reeve/contract/api";
import { UiHttpApi } from "effect/ui";
import { refreshesBook } from "#api/book-data";
import { ReeveClient } from "#api/services/ReeveClient";

export class UpdateReceipt extends UiHttpApi.CommandService<UpdateReceipt>()(
  "receipts/UpdateReceipt",
  {
    api: Api,
    client: ReeveClient,
    group: "operations",
    endpoint: "update_receipt",
    invalidates: refreshesBook,
  },
) {}
