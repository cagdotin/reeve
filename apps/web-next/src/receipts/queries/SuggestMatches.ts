import { Api } from "@reeve/contract/api";
import { UiHttpApi } from "effect/ui";
import { BookData, FRESH } from "#api/book-data";
import { ReeveClient } from "#api/services/ReeveClient";

export class SuggestMatches extends UiHttpApi.QueryService<SuggestMatches>()(
  "receipts/SuggestMatches",
  {
    api: Api,
    client: ReeveClient,
    group: "operations",
    endpoint: "suggest_receipt_matches",
    staleTime: FRESH,
    tags: [BookData],
  },
) {}
