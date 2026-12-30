import { Api } from "@reeve/contract/api";
import { UiHttpApi } from "effect/ui";
import { refreshesBook } from "#api/book-data";
import { ReeveClient } from "#api/services/ReeveClient";

export class UpdateProduct extends UiHttpApi.CommandService<UpdateProduct>()(
  "products/UpdateProduct",
  {
    api: Api,
    client: ReeveClient,
    group: "operations",
    endpoint: "update_product",
    invalidates: refreshesBook,
  },
) {}
