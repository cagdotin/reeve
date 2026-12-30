import { Api } from "@reeve/contract/api";
import { UiHttpApi } from "effect/ui";
import { refreshesBook } from "#api/book-data";
import { ReeveClient } from "#api/services/ReeveClient";

export class LinkPayment extends UiHttpApi.CommandService<LinkPayment>()("receipts/LinkPayment", {
  api: Api,
  client: ReeveClient,
  group: "operations",
  endpoint: "link_receipt_payment",
  invalidates: refreshesBook,
}) {}
