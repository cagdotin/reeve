import { Api } from "@reeve/contract/api";
import { UiHttpApi } from "effect/ui";
import { BookData, FRESH } from "#api/book-data";
import { ReeveClient } from "#api/services/ReeveClient";

export class ListProducts extends UiHttpApi.QueryService<ListProducts>()("products/ListProducts", {
  api: Api,
  client: ReeveClient,
  group: "operations",
  endpoint: "list_products",
  staleTime: FRESH,
  tags: [BookData],
}) {}

export const ALL_PRODUCTS = 500;
