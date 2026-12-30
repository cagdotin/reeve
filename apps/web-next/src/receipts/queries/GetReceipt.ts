import { Api } from "@reeve/contract/api";
import { UiHttpApi } from "effect/ui";
import { BookData, FRESH } from "#api/book-data";
import { ReeveClient } from "#api/services/ReeveClient";

export class GetReceipt extends UiHttpApi.QueryService<GetReceipt>()("receipts/GetReceipt", {
  api: Api,
  client: ReeveClient,
  group: "operations",
  endpoint: "get_receipt",
  staleTime: FRESH,
  tags: [BookData],
}) {}
