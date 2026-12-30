import { Api } from "@reeve/contract/api";
import { UiHttpApi } from "effect/ui";
import { BookData, FRESH } from "#api/book-data";
import { ReeveClient } from "#api/services/ReeveClient";

export class SplitPreview extends UiHttpApi.QueryService<SplitPreview>()("receipts/SplitPreview", {
  api: Api,
  client: ReeveClient,
  group: "operations",
  endpoint: "receipt_split_preview",
  staleTime: FRESH,
  tags: [BookData],
}) {}
