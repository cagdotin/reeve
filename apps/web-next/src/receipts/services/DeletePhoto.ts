import { Api } from "@reeve/contract/api";
import { UiHttpApi } from "effect/ui";
import { refreshesBook } from "#api/book-data";
import { ReeveClient } from "#api/services/ReeveClient";

export class DeletePhoto extends UiHttpApi.CommandService<DeletePhoto>()("receipts/DeletePhoto", {
  api: Api,
  client: ReeveClient,
  group: "operations",
  endpoint: "delete_receipt_photo",
  invalidates: refreshesBook,
}) {}
