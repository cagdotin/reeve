import { Api } from "@reeve/contract/api";
import { UiHttpApi } from "effect/ui";
import { refreshesBook } from "#api/book-data";
import { ReeveClient } from "#api/services/ReeveClient";

export class MoveCategory extends UiHttpApi.CommandService<MoveCategory>()(
  "categories/MoveCategory",
  {
    api: Api,
    client: ReeveClient,
    group: "operations",
    endpoint: "move_category",
    invalidates: refreshesBook,
  },
) {}
