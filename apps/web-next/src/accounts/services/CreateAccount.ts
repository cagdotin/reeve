import { Api } from "@reeve/contract/api";
import { UiHttpApi } from "effect/ui";
import { refreshesBook } from "#api/book-data";
import { ReeveClient } from "#api/services/ReeveClient";

export class CreateAccount extends UiHttpApi.CommandService<CreateAccount>()(
  "accounts/CreateAccount",
  {
    api: Api,
    client: ReeveClient,
    group: "operations",
    endpoint: "create_account",
    invalidates: refreshesBook,
  },
) {}
