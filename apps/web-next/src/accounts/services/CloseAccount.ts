import { Api } from "@reeve/contract/api";
import { UiHttpApi } from "effect/ui";
import { refreshesBook } from "#api/book-data";
import { ReeveClient } from "#api/services/ReeveClient";

export class CloseAccount extends UiHttpApi.CommandService<CloseAccount>()(
  "accounts/CloseAccount",
  {
    api: Api,
    client: ReeveClient,
    group: "operations",
    endpoint: "close_account",
    invalidates: refreshesBook,
  },
) {}
