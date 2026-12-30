import { Api } from "@reeve/contract/api";
import { UiHttpApi } from "effect/ui";
import { refreshesBook } from "#api/book-data";
import { ReeveClient } from "#api/services/ReeveClient";

export class DeleteItemCategory extends UiHttpApi.CommandService<DeleteItemCategory>()(
  "products/DeleteItemCategory",
  {
    api: Api,
    client: ReeveClient,
    group: "operations",
    endpoint: "delete_item_category",
    invalidates: refreshesBook,
  },
) {}
