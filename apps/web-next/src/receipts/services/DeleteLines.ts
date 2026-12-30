import { Api } from "@reeve/contract/api";
import { UiHttpApi } from "effect/ui";
import { refreshesBook } from "#api/book-data";
import { ReeveClient } from "#api/services/ReeveClient";

export class DeleteLines extends UiHttpApi.CommandService<DeleteLines>()("receipts/DeleteLines", {
  api: Api,
  client: ReeveClient,
  group: "operations",
  endpoint: "delete_receipt_lines",
  invalidates: refreshesBook,
}) {}
