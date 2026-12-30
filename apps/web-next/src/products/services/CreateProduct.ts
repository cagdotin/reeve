import { Api } from "@reeve/contract/api";
import { UiHttpApi } from "effect/ui";
import { refreshesBook } from "#api/book-data";
import { ReeveClient } from "#api/services/ReeveClient";

export class CreateProduct extends UiHttpApi.CommandService<CreateProduct>()(
  "products/CreateProduct",
  {
    api: Api,
    client: ReeveClient,
    group: "operations",
    endpoint: "create_product",
    invalidates: refreshesBook,
  },
) {}
