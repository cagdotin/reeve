import { Api } from "@reeve/contract/api";
import { UiHttpApi } from "effect/ui";
import { BookData, FRESH } from "#api/book-data";
import { ReeveClient } from "#api/services/ReeveClient";

export class ListRules extends UiHttpApi.QueryService<ListRules>()("rules/ListRules", {
  api: Api,
  client: ReeveClient,
  group: "operations",
  endpoint: "list_rules",
  staleTime: FRESH,
  tags: [BookData],
}) {}
