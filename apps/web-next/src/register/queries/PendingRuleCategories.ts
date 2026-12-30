import { Api } from "@reeve/contract/api";
import { UiHttpApi } from "effect/ui";
import { BookData, FRESH } from "#api/book-data";
import { ReeveClient } from "#api/services/ReeveClient";

export class PendingRuleCategories extends UiHttpApi.QueryService<PendingRuleCategories>()(
  "register/PendingRuleCategories",
  {
    api: Api,
    client: ReeveClient,
    group: "operations",
    endpoint: "pending_rule_categories",
    staleTime: FRESH,
    tags: [BookData],
  },
) {}
