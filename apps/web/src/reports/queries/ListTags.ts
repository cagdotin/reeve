import { Api } from "@reeve/contract/api";
import { UiHttpApi } from "effect/ui";
import { BookData, FRESH } from "#api/book-data";
import { ReeveClient } from "#api/services/ReeveClient";

export class ListTags extends UiHttpApi.QueryService<ListTags>()("reports/ListTags", {
  api: Api,
  client: ReeveClient,
  group: "operations",
  endpoint: "list_tags",
  staleTime: FRESH,
  tags: [BookData],
}) {}
