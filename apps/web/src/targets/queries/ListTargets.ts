import { Api } from "@reeve/contract/api";
import { UiHttpApi } from "effect/ui";
import { BookData, FRESH } from "#api/book-data";
import { ReeveClient } from "#api/services/ReeveClient";

export class ListTargets extends UiHttpApi.QueryService<ListTargets>()("targets/ListTargets", {
  api: Api,
  client: ReeveClient,
  group: "operations",
  endpoint: "list_targets",
  staleTime: FRESH,
  tags: [BookData],
}) {}
