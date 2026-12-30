import { Api } from "@reeve/contract/api";
import { UiHttpApi } from "effect/ui";
import { refreshesBook } from "#api/book-data";
import { ReeveClient } from "#api/services/ReeveClient";

export class RemoveBankCredentials extends UiHttpApi.CommandService<RemoveBankCredentials>()(
  "banks/RemoveBankCredentials",
  {
    api: Api,
    client: ReeveClient,
    group: "operations",
    endpoint: "remove_bank_credentials",
    invalidates: refreshesBook,
  },
) {}
