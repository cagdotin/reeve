import { Api } from "@reeve/contract/api";
import { UiHttpApi } from "effect/ui";
import { refreshesBook } from "#api/book-data";
import { ReeveClient } from "#api/services/ReeveClient";

export class ApplyRuleCategories extends UiHttpApi.CommandService<ApplyRuleCategories>()(
  "register/ApplyRuleCategories",
  {
    api: Api,
    client: ReeveClient,
    group: "operations",
    endpoint: "apply_rule_categories",
    invalidates: refreshesBook,
  },
) {}
