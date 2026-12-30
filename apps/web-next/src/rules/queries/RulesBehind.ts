import { Api } from "@reeve/contract/api";
import { UiHttpApi } from "effect/ui";
import { BookData, FRESH } from "#api/book-data";
import { ReeveClient } from "#api/services/ReeveClient";

export class RulesBehind extends UiHttpApi.QueryService<RulesBehind>()("rules/RulesBehind", {
  api: Api,
  client: ReeveClient,
  group: "operations",
  endpoint: "transaction_rules",
  staleTime: FRESH,
  tags: [BookData],
}) {}
