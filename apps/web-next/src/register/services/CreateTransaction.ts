import { Api } from "@reeve/contract/api";
import { UiHttpApi } from "effect/ui";
import { refreshesBook } from "#api/book-data";
import { ReeveClient } from "#api/services/ReeveClient";

export class CreateTransaction extends UiHttpApi.CommandService<CreateTransaction>()(
  "register/CreateTransaction",
  {
    api: Api,
    client: ReeveClient,
    group: "operations",
    endpoint: "create_transaction",
    invalidates: refreshesBook,
  },
) {}
