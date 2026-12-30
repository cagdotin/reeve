import { Api } from "@reeve/contract/api";
import { UiHttpApi } from "effect/ui";
import { refreshesBook } from "#api/book-data";
import { ReeveClient } from "#api/services/ReeveClient";

export class UpdateAccount extends UiHttpApi.CommandService<UpdateAccount>()(
  "accounts/UpdateAccount",
  {
    api: Api,
    client: ReeveClient,
    group: "operations",
    endpoint: "update_account",
    invalidates: refreshesBook,
  },
) {}
