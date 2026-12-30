import { Api } from "@reeve/contract/api";
import { UiHttpApi } from "effect/ui";
import { refreshesBook } from "#api/book-data";
import { ReeveClient } from "#api/services/ReeveClient";

export class DismissAccountSuggestion extends UiHttpApi.CommandService<DismissAccountSuggestion>()(
  "rules/DismissAccountSuggestion",
  {
    api: Api,
    client: ReeveClient,
    group: "operations",
    endpoint: "dismiss_account_suggestion",
    invalidates: refreshesBook,
  },
) {}
