import { Api } from "@reeve/contract/api";
import { UiHttpApi } from "effect/ui";
import { BookData, FRESH } from "#api/book-data";
import { ReeveClient } from "#api/services/ReeveClient";

export class RuleActivity extends UiHttpApi.QueryService<RuleActivity>()("rules/RuleActivity", {
  api: Api,
  client: ReeveClient,
  group: "operations",
  endpoint: "rule_activity",
  staleTime: FRESH,
  tags: [BookData],
}) {}
