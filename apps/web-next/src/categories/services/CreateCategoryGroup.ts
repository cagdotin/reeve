import { Api } from "@reeve/contract/api";
import { UiHttpApi } from "effect/ui";
import { refreshesBook } from "#api/book-data";
import { ReeveClient } from "#api/services/ReeveClient";

export class CreateCategoryGroup extends UiHttpApi.CommandService<CreateCategoryGroup>()(
  "categories/CreateCategoryGroup",
  {
    api: Api,
    client: ReeveClient,
    group: "operations",
    endpoint: "create_category_group",
    invalidates: refreshesBook,
  },
) {}
