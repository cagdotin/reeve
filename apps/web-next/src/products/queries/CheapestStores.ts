import { Api } from "@reeve/contract/api";
import { UiHttpApi } from "effect/ui";
import { BookData, FRESH } from "#api/book-data";
import { ReeveClient } from "#api/services/ReeveClient";

export class CheapestStores extends UiHttpApi.QueryService<CheapestStores>()(
  "products/CheapestStores",
  {
    api: Api,
    client: ReeveClient,
    group: "operations",
    endpoint: "cheapest_stores",
    staleTime: FRESH,
    tags: [BookData],
  },
) {}
