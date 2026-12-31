import { Api } from "@reeve/contract/api";
import { UiHttpApi } from "effect/ui";
import { refreshesBook } from "#api/book-data";
import { ReeveClient } from "#api/services/ReeveClient";

export class DeleteReceipt extends UiHttpApi.CommandService<DeleteReceipt>()(
  "receipts/DeleteReceipt",
  {
    api: Api,
    client: ReeveClient,
    group: "operations",
    endpoint: "delete_receipt",
    invalidates: refreshesBook,
  },
) {}
