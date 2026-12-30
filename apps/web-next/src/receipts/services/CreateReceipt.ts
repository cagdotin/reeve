import { Api } from "@reeve/contract/api";
import { UiHttpApi } from "effect/ui";
import { refreshesBook } from "#api/book-data";
import { ReeveClient } from "#api/services/ReeveClient";

export class CreateReceipt extends UiHttpApi.CommandService<CreateReceipt>()(
  "receipts/CreateReceipt",
  {
    api: Api,
    client: ReeveClient,
    group: "operations",
    endpoint: "create_receipt",
    invalidates: refreshesBook,
  },
) {}
