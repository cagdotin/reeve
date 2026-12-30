import { Api } from "@reeve/contract/api";
import { UiHttpApi } from "effect/ui";
import { refreshesBook } from "#api/book-data";
import { ReeveClient } from "#api/services/ReeveClient";

export class UpdateAdjustment extends UiHttpApi.CommandService<UpdateAdjustment>()(
  "receipts/UpdateAdjustment",
  {
    api: Api,
    client: ReeveClient,
    group: "operations",
    endpoint: "update_receipt_adjustment",
    invalidates: refreshesBook,
  },
) {}
