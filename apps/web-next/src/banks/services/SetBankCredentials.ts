import { Api } from "@reeve/contract/api";
import { UiHttpApi } from "effect/ui";
import { refreshesBook } from "#api/book-data";
import { ReeveClient } from "#api/services/ReeveClient";

export class SetBankCredentials extends UiHttpApi.CommandService<SetBankCredentials>()(
  "banks/SetBankCredentials",
  {
    api: Api,
    client: ReeveClient,
    group: "operations",
    endpoint: "set_bank_credentials",
    invalidates: refreshesBook,
  },
) {}
