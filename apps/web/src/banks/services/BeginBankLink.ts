import { Api } from "@reeve/contract/api";
import { UiHttpApi } from "effect/ui";
import { refreshesBook } from "#api/book-data";
import { ReeveClient } from "#api/services/ReeveClient";

export class BeginBankLink extends UiHttpApi.CommandService<BeginBankLink>()(
  "banks/BeginBankLink",
  {
    api: Api,
    client: ReeveClient,
    group: "operations",
    endpoint: "begin_bank_link",
    invalidates: refreshesBook,
  },
) {}
