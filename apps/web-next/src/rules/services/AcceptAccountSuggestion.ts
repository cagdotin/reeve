import { Api } from "@reeve/contract/api";
import { UiHttpApi } from "effect/ui";
import { refreshesBook } from "#api/book-data";
import { ReeveClient } from "#api/services/ReeveClient";

export class AcceptAccountSuggestion extends UiHttpApi.CommandService<AcceptAccountSuggestion>()(
  "rules/AcceptAccountSuggestion",
  {
    api: Api,
    client: ReeveClient,
    group: "operations",
    endpoint: "accept_account_suggestion",
    invalidates: refreshesBook,
  },
) {}
