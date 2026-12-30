import { Api } from "@reeve/contract/api";
import { UiHttpApi } from "effect/ui";
import { refreshesBook } from "#api/book-data";
import { ReeveClient } from "#api/services/ReeveClient";

export class UpdateItemCategory extends UiHttpApi.CommandService<UpdateItemCategory>()(
  "products/UpdateItemCategory",
  {
    api: Api,
    client: ReeveClient,
    group: "operations",
    endpoint: "update_item_category",
    invalidates: refreshesBook,
  },
) {}
