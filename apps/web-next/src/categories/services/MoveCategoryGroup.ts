import { Api } from "@reeve/contract/api";
import { UiHttpApi } from "effect/ui";
import { refreshesBook } from "#api/book-data";
import { ReeveClient } from "#api/services/ReeveClient";

export class MoveCategoryGroup extends UiHttpApi.CommandService<MoveCategoryGroup>()(
  "categories/MoveCategoryGroup",
  {
    api: Api,
    client: ReeveClient,
    group: "operations",
    endpoint: "move_category_group",
    invalidates: refreshesBook,
  },
) {}
