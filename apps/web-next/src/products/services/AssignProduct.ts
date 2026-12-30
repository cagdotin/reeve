import { Api } from "@reeve/contract/api";
import { UiHttpApi } from "effect/ui";
import { refreshesBook } from "#api/book-data";
import { ReeveClient } from "#api/services/ReeveClient";

export class AssignProduct extends UiHttpApi.CommandService<AssignProduct>()(
  "products/AssignProduct",
  {
    api: Api,
    client: ReeveClient,
    group: "operations",
    endpoint: "assign_line_product",
    invalidates: refreshesBook,
  },
) {}
