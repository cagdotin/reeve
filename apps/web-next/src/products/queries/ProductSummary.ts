import { Api } from "@reeve/contract/api";
import { UiHttpApi } from "effect/ui";
import { BookData, FRESH } from "#api/book-data";
import { ReeveClient } from "#api/services/ReeveClient";

export class ProductSummary extends UiHttpApi.QueryService<ProductSummary>()(
  "products/ProductSummary",
  {
    api: Api,
    client: ReeveClient,
    group: "operations",
    endpoint: "product_summary",
    staleTime: FRESH,
    tags: [BookData],
  },
) {}
