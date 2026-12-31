import { Api } from "@reeve/contract/api";
import { UiHttpApi } from "effect/ui";
import { refreshesBook } from "#api/book-data";
import { ReeveClient } from "#api/services/ReeveClient";

export class UpdateLine extends UiHttpApi.CommandService<UpdateLine>()("receipts/UpdateLine", {
  api: Api,
  client: ReeveClient,
  group: "operations",
  endpoint: "update_receipt_line",
  invalidates: refreshesBook,
}) {}
