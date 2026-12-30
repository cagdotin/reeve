import { Api } from "@reeve/contract/api";
import { UiHttpApi } from "effect/ui";
import { BookData, FRESH } from "#api/book-data";
import { ReeveClient } from "#api/services/ReeveClient";

export class ListItemCategories extends UiHttpApi.QueryService<ListItemCategories>()(
  "products/ListItemCategories",
  {
    api: Api,
    client: ReeveClient,
    group: "operations",
    endpoint: "list_item_categories",
    staleTime: FRESH,
    tags: [BookData],
  },
) {}
