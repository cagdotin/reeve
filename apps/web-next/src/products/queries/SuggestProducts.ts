import { Api } from "@reeve/contract/api";
import { UiHttpApi } from "effect/ui";
import { BookData, FRESH } from "#api/book-data";
import { ReeveClient } from "#api/services/ReeveClient";

export class SuggestProducts extends UiHttpApi.QueryService<SuggestProducts>()(
  "products/SuggestProducts",
  {
    api: Api,
    client: ReeveClient,
    group: "operations",
    endpoint: "suggest_products",
    staleTime: FRESH,
    tags: [BookData],
  },
) {}
