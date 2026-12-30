import { Api } from "@reeve/contract/api";
import { UiHttpApi } from "effect/ui";
import { BookData, FRESH } from "#api/book-data";
import { ReeveClient } from "#api/services/ReeveClient";

export class SuggestedMerges extends UiHttpApi.QueryService<SuggestedMerges>()(
  "payees/SuggestedMerges",
  {
    api: Api,
    client: ReeveClient,
    group: "operations",
    endpoint: "suggest_payee_merges",
    staleTime: FRESH,
    tags: [BookData],
  },
) {}
