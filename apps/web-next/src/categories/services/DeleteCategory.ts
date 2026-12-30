import { Api } from "@reeve/contract/api";
import { UiHttpApi } from "effect/ui";
import { refreshesBook } from "#api/book-data";
import { ReeveClient } from "#api/services/ReeveClient";

export class DeleteCategory extends UiHttpApi.CommandService<DeleteCategory>()(
  "categories/DeleteCategory",
  {
    api: Api,
    client: ReeveClient,
    group: "operations",
    endpoint: "delete_category",
    invalidates: refreshesBook,
  },
) {}
