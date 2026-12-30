import { Api } from "@reeve/contract/api";
import { UiHttpApi } from "effect/ui";
import { BookData, FRESH } from "#api/book-data";
import { ReeveClient } from "#api/services/ReeveClient";

export class GetProduct extends UiHttpApi.QueryService<GetProduct>()("products/GetProduct", {
  api: Api,
  client: ReeveClient,
  group: "operations",
  endpoint: "get_product",
  staleTime: FRESH,
  tags: [BookData],
}) {}
