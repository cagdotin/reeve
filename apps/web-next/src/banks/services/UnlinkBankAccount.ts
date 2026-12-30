import { Api } from "@reeve/contract/api";
import { UiHttpApi } from "effect/ui";
import { refreshesBook } from "#api/book-data";
import { ReeveClient } from "#api/services/ReeveClient";

export class UnlinkBankAccount extends UiHttpApi.CommandService<UnlinkBankAccount>()(
  "banks/UnlinkBankAccount",
  {
    api: Api,
    client: ReeveClient,
    group: "operations",
    endpoint: "unlink_bank_account",
    invalidates: refreshesBook,
  },
) {}
