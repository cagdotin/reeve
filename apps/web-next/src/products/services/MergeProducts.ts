import { Api } from "@reeve/contract/api";
import { UiHttpApi } from "effect/ui";
import { refreshesBook } from "#api/book-data";
import { ReeveClient } from "#api/services/ReeveClient";

export class MergeProducts extends UiHttpApi.CommandService<MergeProducts>()(
  "products/MergeProducts",
  {
    api: Api,
    client: ReeveClient,
    group: "operations",
    endpoint: "merge_products",
    invalidates: refreshesBook,
  },
) {}
