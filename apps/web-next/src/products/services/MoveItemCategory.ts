import { Api } from "@reeve/contract/api";
import { UiHttpApi } from "effect/ui";
import { refreshesBook } from "#api/book-data";
import { ReeveClient } from "#api/services/ReeveClient";

export class MoveItemCategory extends UiHttpApi.CommandService<MoveItemCategory>()(
  "products/MoveItemCategory",
  {
    api: Api,
    client: ReeveClient,
    group: "operations",
    endpoint: "move_item_category",
    invalidates: refreshesBook,
  },
) {}
