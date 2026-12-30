import { Api } from "@reeve/contract/api";
import { UiHttpApi } from "effect/ui";
import { BookData, FRESH } from "#api/book-data";
import { ReeveClient } from "#api/services/ReeveClient";

export class PriceHistory extends UiHttpApi.QueryService<PriceHistory>()("products/PriceHistory", {
  api: Api,
  client: ReeveClient,
  group: "operations",
  endpoint: "product_price_history",
  staleTime: FRESH,
  tags: [BookData],
}) {}
