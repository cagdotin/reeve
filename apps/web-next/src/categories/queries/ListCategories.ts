import { Api } from "@reeve/contract/api";
import { UiHttpApi } from "effect/ui";
import { BookData, FRESH } from "#api/book-data";
import { ReeveClient } from "#api/services/ReeveClient";

export class ListCategories extends UiHttpApi.QueryService<ListCategories>()(
  "categories/ListCategories",
  {
    api: Api,
    client: ReeveClient,
    group: "operations",
    endpoint: "list_categories",
    staleTime: FRESH,
    tags: [BookData],
  },
) {}
