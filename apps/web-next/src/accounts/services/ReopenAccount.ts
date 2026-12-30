import { Api } from "@reeve/contract/api";
import { UiHttpApi } from "effect/ui";
import { refreshesBook } from "#api/book-data";
import { ReeveClient } from "#api/services/ReeveClient";

export class ReopenAccount extends UiHttpApi.CommandService<ReopenAccount>()(
  "accounts/ReopenAccount",
  {
    api: Api,
    client: ReeveClient,
    group: "operations",
    endpoint: "reopen_account",
    invalidates: refreshesBook,
  },
) {}
