import { Api } from "@reeve/contract/api";
import { UiHttpApi } from "effect/ui";
import { refreshesBook } from "#api/book-data";
import { ReeveClient } from "#api/services/ReeveClient";

export class UpdateCategory extends UiHttpApi.CommandService<UpdateCategory>()(
  "categories/UpdateCategory",
  {
    api: Api,
    client: ReeveClient,
    group: "operations",
    endpoint: "update_category",
    invalidates: refreshesBook,
  },
) {}
