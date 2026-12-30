import { Api } from "@reeve/contract/api";
import { UiHttpApi } from "effect/ui";
import { refreshesBook } from "#api/book-data";
import { ReeveClient } from "#api/services/ReeveClient";

export class DeleteCategoryGroup extends UiHttpApi.CommandService<DeleteCategoryGroup>()(
  "categories/DeleteCategoryGroup",
  {
    api: Api,
    client: ReeveClient,
    group: "operations",
    endpoint: "delete_category_group",
    invalidates: refreshesBook,
  },
) {}
