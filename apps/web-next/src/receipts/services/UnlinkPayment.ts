import { Api } from "@reeve/contract/api";
import { UiHttpApi } from "effect/ui";
import { refreshesBook } from "#api/book-data";
import { ReeveClient } from "#api/services/ReeveClient";

export class UnlinkPayment extends UiHttpApi.CommandService<UnlinkPayment>()(
  "receipts/UnlinkPayment",
  {
    api: Api,
    client: ReeveClient,
    group: "operations",
    endpoint: "unlink_receipt_payment",
    invalidates: refreshesBook,
  },
) {}
