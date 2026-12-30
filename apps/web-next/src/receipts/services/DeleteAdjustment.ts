import { Api } from "@reeve/contract/api";
import { UiHttpApi } from "effect/ui";
import { refreshesBook } from "#api/book-data";
import { ReeveClient } from "#api/services/ReeveClient";

export class DeleteAdjustment extends UiHttpApi.CommandService<DeleteAdjustment>()(
  "receipts/DeleteAdjustment",
  {
    api: Api,
    client: ReeveClient,
    group: "operations",
    endpoint: "delete_receipt_adjustment",
    invalidates: refreshesBook,
  },
) {}
