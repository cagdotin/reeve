import { Api } from "@reeve/contract/api";
import { UiHttpApi } from "effect/ui";
import { refreshesBook } from "#api/book-data";
import { ReeveClient } from "#api/services/ReeveClient";

export class ApplyReceipt extends UiHttpApi.CommandService<ApplyReceipt>()(
  "receipts/ApplyReceipt",
  {
    api: Api,
    client: ReeveClient,
    group: "operations",
    endpoint: "apply_receipt_to_transaction",
    invalidates: refreshesBook,
  },
) {}
