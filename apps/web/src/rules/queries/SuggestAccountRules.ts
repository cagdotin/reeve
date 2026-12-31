import { Api } from "@reeve/contract/api";
import { UiHttpApi } from "effect/ui";
import { BookData, FRESH } from "#api/book-data";
import { ReeveClient } from "#api/services/ReeveClient";

export class SuggestAccountRules extends UiHttpApi.QueryService<SuggestAccountRules>()(
  "rules/SuggestAccountRules",
  {
    api: Api,
    client: ReeveClient,
    group: "operations",
    endpoint: "suggest_account_rules",
    staleTime: FRESH,
    tags: [BookData],
  },
) {}
