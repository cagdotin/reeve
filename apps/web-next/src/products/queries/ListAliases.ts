import { Api } from "@reeve/contract/api";
import { UiHttpApi } from "effect/ui";
import { BookData, FRESH } from "#api/book-data";
import { ReeveClient } from "#api/services/ReeveClient";

export class ListAliases extends UiHttpApi.QueryService<ListAliases>()("products/ListAliases", {
  api: Api,
  client: ReeveClient,
  group: "operations",
  endpoint: "list_aliases",
  staleTime: FRESH,
  tags: [BookData],
}) {}
