import { Api } from "@reeve/contract/api";
import { UiHttpApi } from "effect/ui";
import { BookData, FRESH } from "#api/book-data";
import { ReeveClient } from "#api/services/ReeveClient";

export class ListReceipts extends UiHttpApi.QueryService<ListReceipts>()("receipts/ListReceipts", {
  api: Api,
  client: ReeveClient,
  group: "operations",
  endpoint: "list_receipts",
  staleTime: FRESH,
  tags: [BookData],
}) {}
