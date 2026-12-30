import { Api } from "@reeve/contract/api";
import { UiHttpApi } from "effect/ui";
import { refreshesBook } from "#api/book-data";
import { ReeveClient } from "#api/services/ReeveClient";

export class CreateItemCategory extends UiHttpApi.CommandService<CreateItemCategory>()(
  "products/CreateItemCategory",
  {
    api: Api,
    client: ReeveClient,
    group: "operations",
    endpoint: "create_item_category",
    invalidates: refreshesBook,
  },
) {}
