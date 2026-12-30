import { Api } from "@reeve/contract/api";
import { UiHttpApi } from "effect/ui";
import { BookData, FRESH } from "#api/book-data";
import { ReeveClient } from "#api/services/ReeveClient";

export class ProductActivity extends UiHttpApi.QueryService<ProductActivity>()(
  "products/ProductActivity",
  {
    api: Api,
    client: ReeveClient,
    group: "operations",
    endpoint: "product_activity",
    staleTime: FRESH,
    tags: [BookData],
  },
) {}
