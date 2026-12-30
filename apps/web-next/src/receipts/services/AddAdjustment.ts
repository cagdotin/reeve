import { Api } from "@reeve/contract/api";
import { UiHttpApi } from "effect/ui";
import { refreshesBook } from "#api/book-data";
import { ReeveClient } from "#api/services/ReeveClient";

export class AddAdjustment extends UiHttpApi.CommandService<AddAdjustment>()(
  "receipts/AddAdjustment",
  {
    api: Api,
    client: ReeveClient,
    group: "operations",
    endpoint: "add_receipt_adjustment",
    invalidates: refreshesBook,
  },
) {}
