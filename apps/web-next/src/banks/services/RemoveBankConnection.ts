import { Api } from "@reeve/contract/api";
import { UiHttpApi } from "effect/ui";
import { refreshesBook } from "#api/book-data";
import { ReeveClient } from "#api/services/ReeveClient";

export class RemoveBankConnection extends UiHttpApi.CommandService<RemoveBankConnection>()(
  "banks/RemoveBankConnection",
  {
    api: Api,
    client: ReeveClient,
    group: "operations",
    endpoint: "remove_bank_connection",
    invalidates: refreshesBook,
  },
) {}
