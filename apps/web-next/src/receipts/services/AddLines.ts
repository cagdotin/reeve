import { Api } from "@reeve/contract/api";
import { UiHttpApi } from "effect/ui";
import { refreshesBook } from "#api/book-data";
import { ReeveClient } from "#api/services/ReeveClient";

export class AddLines extends UiHttpApi.CommandService<AddLines>()("receipts/AddLines", {
  api: Api,
  client: ReeveClient,
  group: "operations",
  endpoint: "add_receipt_lines",
  invalidates: refreshesBook,
}) {}
