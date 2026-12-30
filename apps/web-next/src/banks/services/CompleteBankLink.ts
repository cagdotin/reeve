import { Api } from "@reeve/contract/api";
import { UiHttpApi } from "effect/ui";
import { refreshesBook } from "#api/book-data";
import { ReeveClient } from "#api/services/ReeveClient";

export class CompleteBankLink extends UiHttpApi.CommandService<CompleteBankLink>()(
  "banks/CompleteBankLink",
  {
    api: Api,
    client: ReeveClient,
    group: "operations",
    endpoint: "complete_bank_link",
    invalidates: refreshesBook,
  },
) {}
