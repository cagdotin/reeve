import { Api } from "@reeve/contract/api";
import { UiHttpApi } from "effect/ui";
import { refreshesBook } from "#api/book-data";
import { ReeveClient } from "#api/services/ReeveClient";

export class CreateCategory extends UiHttpApi.CommandService<CreateCategory>()(
  "categories/CreateCategory",
  {
    api: Api,
    client: ReeveClient,
    group: "operations",
    endpoint: "create_category",
    invalidates: refreshesBook,
  },
) {}
