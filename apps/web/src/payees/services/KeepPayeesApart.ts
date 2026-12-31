import { Api } from "@reeve/contract/api";
import { UiHttpApi } from "effect/ui";
import { refreshesBook } from "#api/book-data";
import { ReeveClient } from "#api/services/ReeveClient";

export class KeepPayeesApart extends UiHttpApi.CommandService<KeepPayeesApart>()(
  "payees/KeepPayeesApart",
  {
    api: Api,
    client: ReeveClient,
    group: "operations",
    endpoint: "keep_payees_apart",
    invalidates: refreshesBook,
  },
) {}
