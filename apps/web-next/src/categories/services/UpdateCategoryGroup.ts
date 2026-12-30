import { Api } from "@reeve/contract/api";
import { UiHttpApi } from "effect/ui";
import { refreshesBook } from "#api/book-data";
import { ReeveClient } from "#api/services/ReeveClient";

export class UpdateCategoryGroup extends UiHttpApi.CommandService<UpdateCategoryGroup>()(
  "categories/UpdateCategoryGroup",
  {
    api: Api,
    client: ReeveClient,
    group: "operations",
    endpoint: "update_category_group",
    invalidates: refreshesBook,
  },
) {}
