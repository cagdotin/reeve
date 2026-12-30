import { Api } from "@reeve/contract/api";
import { UiHttpApi } from "effect/ui";
import { refreshesBook } from "#api/book-data";
import { ReeveClient } from "#api/services/ReeveClient";

export class UpdateTransaction extends UiHttpApi.CommandService<UpdateTransaction>()(
  "register/UpdateTransaction",
  {
    api: Api,
    client: ReeveClient,
    group: "operations",
    endpoint: "update_transaction",
    invalidates: refreshesBook,
  },
) {}
